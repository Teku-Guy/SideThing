//! The link to an agent as the screen sees it, through the UI's WebSocket, and
//! pairing with the real agent's server over TCP. The steps of the link itself
//! are tested in `src/agent/tests.rs`.

use std::fs;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::net::{TcpListener, TcpStream};
use tokio::runtime::Runtime;
use tokio::time::{sleep, timeout};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

use sidething_agent::config::{open_pairing, token_at, ConfigFile};
use sidething_agent::server::{Server, Settings, Waits};
use sidething_device_core::agent::{AgentLink, Tcp};
use sidething_device_core::clock::{Clock as _, FakeClock};
use sidething_device_core::hub::Hub;
use sidething_device_core::pomodoro::{Block, BlockPhase, Pomodoro};
use sidething_device_core::tokens::{TokenFile, TokenStore, Tokens};
use sidething_protocol::AgentLinkState;

/// Longer than the longest wait here, which is a backoff of a few seconds.
const WAIT: Duration = Duration::from_secs(40);
const SILENCE: Duration = Duration::from_millis(300);
const NOW_MS: u64 = 1_800_000_000_000;

fn hub(clock: &FakeClock, rigs: &[&str], may_accept: bool) -> Arc<Hub> {
    let block = Block {
        phase: BlockPhase::Work,
        minutes: 50,
    };
    let timer = Pomodoro::new(vec![block], clock).expect("one block");
    let rigs = rigs.iter().map(|rig| (*rig).to_owned()).collect();
    Hub::with_agents(timer, Arc::new(clock.clone()), rigs, may_accept)
}

/// One screen, connected to a server of its own in front of `hub`.
struct Screen(WebSocketStream<MaybeTlsStream<TcpStream>>);

/// The payload of the last `time.now` that [`Screen::until`] read past.
type Time = Option<Value>;

impl Screen {
    async fn silent(hub: &Arc<Hub>) -> Screen {
        let listener = TcpListener::bind("127.0.0.1:0").await.expect("a port");
        let address = listener.local_addr().expect("its address");
        let app = hub.router("no-ui-here");
        tokio::spawn(async move { axum::serve(listener, app).await });
        let (socket, _) = connect_async(format!("ws://{address}/ws"))
            .await
            .expect("the socket");
        Screen(socket)
    }

    /// Connect, say hello and read the timer's state, which comes first.
    async fn open(hub: &Arc<Hub>) -> Screen {
        let mut screen = Screen::silent(hub).await;
        screen.hello().await;
        assert_eq!(screen.next().await["type"], "pomodoro.state");
        screen
    }

    async fn send(&mut self, kind: &str, payload: Value) {
        let frame = json!({
            "v": 0, "type": kind, "id": "u1", "ts": 1, "from": "ui", "payload": payload,
        });
        let sent = self.0.send(Message::text(frame.to_string())).await;
        sent.expect("sent");
    }

    async fn hello(&mut self) {
        self.send("hello", json!({"role": "ui", "version": "0"}))
            .await;
    }

    async fn answer(&mut self, link: &Value, accepted: bool) {
        let payload = json!({"rig": link["rig"], "offer": link["offer"], "accepted": accepted});
        self.send("agent.pair", payload).await;
    }

    async fn next(&mut self) -> Value {
        let frame = timeout(WAIT, self.0.next()).await.expect("in time");
        match frame.expect("open").expect("readable") {
            Message::Text(text) => serde_json::from_str(text.as_str()).expect("JSON"),
            other => panic!("expected a frame, got {other:?}"),
        }
    }

    /// The payload of the next frame, which is an `agent.link`.
    async fn link(&mut self) -> Value {
        let frame = self.next().await;
        assert_eq!(frame["type"], "agent.link", "{frame}");
        assert_eq!(frame["from"], "device");
        assert!(frame.get("re").is_none(), "a state answers nobody: {frame}");
        frame["payload"].clone()
    }

    /// Read `agent.link` frames until one says this.
    async fn until(&mut self, state: &str, reason: Option<&str>) -> Value {
        self.until_with_time(state, reason).await.0
    }

    /// The same, for a core whose clock an agent may set meanwhile: any
    /// `time.now` on the way is read too.
    async fn until_with_time(&mut self, state: &str, reason: Option<&str>) -> (Value, Time) {
        let mut time = None;
        loop {
            let frame = self.next().await;
            if frame["type"] == "time.now" {
                assert_eq!(frame["from"], "device");
                assert!(frame.get("re").is_none(), "the time answers nobody");
                time = Some(frame["payload"].clone());
                continue;
            }
            assert_eq!(frame["type"], "agent.link", "{frame}");
            let link = &frame["payload"];
            if link["state"] == state && link["reason"].as_str() == reason {
                return (link.clone(), time);
            }
        }
    }

    async fn expect_silence(&mut self) {
        if let Ok(frame) = timeout(SILENCE, self.0.next()).await {
            panic!("nothing should have come, but this did: {frame:?}");
        }
    }
}

#[tokio::test]
async fn a_screen_hears_of_every_agent_after_hello_and_of_each_change_once() {
    let clock = FakeClock::new();
    let hub = hub(&clock, &["desktop", "laptop"], true);
    hub.set_agent("laptop", AgentLinkState::Offline);
    let mut early = Screen::silent(&hub).await;
    hub.set_agent("desktop", AgentLinkState::Online);
    early.expect_silence().await;

    early.hello().await;
    assert_eq!(early.next().await["type"], "pomodoro.state");
    let online = json!({"rig": "desktop", "state": "online"});
    let offline = json!({"rig": "laptop", "state": "offline"});
    assert_eq!(early.link().await, online);
    assert_eq!(early.link().await, offline);

    let mut second = Screen::open(&hub).await;
    assert_eq!(second.link().await, online);
    assert_eq!(second.link().await, offline);
    // The same state again is no news, and neither is an agent nobody knows.
    hub.set_agent("laptop", AgentLinkState::Offline);
    hub.set_agent("nobody", AgentLinkState::Online);
    hub.set_agent("desktop", AgentLinkState::Offline);
    for screen in [&mut early, &mut second] {
        assert_eq!(
            screen.link().await,
            json!({"rig": "desktop", "state": "offline"})
        );
        screen.expect_silence().await;
    }
}

#[tokio::test]
async fn a_prompt_takes_one_answer_that_names_it() {
    let clock = FakeClock::new();
    let hub = hub(&clock, &["desktop", "laptop"], true);
    let mut screen = Screen::open(&hub).await;
    screen.until("connecting", None).await;
    screen.until("connecting", None).await;
    let mut answer = hub.ask_to_pair("desktop", false);
    let link = screen.until("pairing", None).await;

    let wrong_offer = json!({"rig": "desktop", "offer": "another"});
    let wrong_rig = json!({"rig": "laptop", "offer": link["offer"]});
    for wrong in [&wrong_offer, &wrong_rig] {
        screen.answer(wrong, true).await;
    }
    screen.expect_silence().await;
    assert!(answer.try_recv().is_err(), "no answer yet");

    screen.answer(&link, false).await;
    screen.answer(&link, true).await;
    let first = timeout(WAIT, &mut answer).await.expect("in time");
    assert_eq!(first, Ok(false), "the first one counts");
    // An `input.event` is not an answer: any touch is one of those.
    let mut answer = hub.ask_to_pair("desktop", false);
    let press = json!({"control": "dial_press", "action": "press"});
    screen.send("input.event", press).await;
    screen.until("pairing", None).await;
    screen.expect_silence().await;
    assert!(answer.try_recv().is_err());
}

#[tokio::test]
async fn a_core_that_listens_to_other_machines_takes_no_yes() {
    let clock = FakeClock::new();
    let hub = hub(&clock, &["desktop"], false);
    let mut screen = Screen::open(&hub).await;
    let mut answer = hub.ask_to_pair("desktop", false);
    let link = screen.until("pairing", None).await;
    screen.answer(&link, true).await;
    screen.expect_silence().await;
    assert!(answer.try_recv().is_err(), "the yes was not taken");
    screen.answer(&link, false).await;
    let said = timeout(WAIT, answer).await.expect("in time");
    assert_eq!(said, Ok(false), "a no is");
}

/// The PC's clock.
struct PcClock;

impl sidething_agent::clock::Clock for PcClock {
    fn now_ms(&self) -> u64 {
        NOW_MS
    }
    fn utc_offset_min(&self) -> Option<i32> {
        Some(-480)
    }
}

/// The real agent's server and its real config file, on a runtime of its own,
/// so that stopping it closes every link as a stopped process does.
struct Agent {
    address: SocketAddr,
    runtime: Option<Runtime>,
}

impl Agent {
    async fn start(address: &str, config: &Path) -> Agent {
        let address: SocketAddr = address.parse().expect("an address");
        let runtime = Runtime::new().expect("a runtime");
        // A restarted agent asks for the port it had, which can stay taken a
        // moment. Another program could be given it in between: then this tries
        // for ten seconds and the test fails, saying so.
        for _ in 0..100 {
            let settings = Settings {
                rig: "desktop".to_owned(),
                version: "9.9.9".to_owned(),
                store: Arc::new(ConfigFile::new(config)),
                clock: Box::new(PcClock),
                log: Arc::new(|line: &str| println!("the agent: {line}")),
                waits: Waits::default(),
                serve_own_addresses: None,
                media: None,
            };
            let bound = runtime.spawn(Server::bind(address, settings)).await;
            if let Ok(server) = bound.expect("it ran") {
                let address = server.local_addr().expect("its address");
                runtime.spawn(server.run());
                return Agent {
                    address,
                    runtime: Some(runtime),
                };
            }
            sleep(Duration::from_millis(100)).await;
        }
        panic!("the agent could not listen on {address}");
    }
}

impl Drop for Agent {
    fn drop(&mut self) {
        if let Some(runtime) = self.runtime.take() {
            runtime.shutdown_background();
        }
    }
}

struct Folder(PathBuf);

impl Folder {
    fn new() -> Folder {
        let name = format!("sidething-core-pairing-{}", std::process::id());
        let folder = std::env::temp_dir().join(name);
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).expect("the folder");
        Folder(folder)
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// The acceptance criteria of issue #16 in one story, against the real agent.
#[tokio::test]
async fn pairing_with_the_real_agent_from_the_first_refusal_to_a_restart() {
    let folder = Folder::new();
    let on_pc = folder.0.join("pc.toml");
    let on_device = folder.0.join("device.toml");
    fs::write(&on_pc, "[agent]\nrig = \"desktop\"\n").expect("the PC's config");
    let device_tokens = || -> Tokens {
        let store = TokenStore::new(TokenFile::next_to(&on_device));
        store.read("desktop").expect("the device's tokens")
    };
    let pc_token = || token_at(&on_pc).expect("the PC's config");

    let agent = Agent::start("127.0.0.1:0", &on_pc).await;
    let address = agent.address.to_string();
    let clock = FakeClock::new();
    let before = clock.unix_ms();
    let hub = hub(&clock, &["desktop"], true);
    let mut screen = Screen::open(&hub).await;
    let address_of_agent = agent.address;
    let start_core = || {
        let link = AgentLink::new(
            "desktop".to_owned(),
            Tcp(address_of_agent),
            Arc::clone(&hub),
            Arc::new(clock.clone()),
            Arc::new(TokenStore::new(TokenFile::next_to(&on_device))),
        );
        tokio::spawn(link.run())
    };
    let link = start_core();

    // Nobody has opened pairing on the PC.
    screen.until("attention", Some("not_paired")).await;

    // It is opened, and the person at the device says no.
    open_pairing(&on_pc, NOW_MS).expect("pairing opened");
    let prompt = screen.until("pairing", None).await;
    assert_eq!(pc_token(), None, "no press, nothing stored on the PC");
    assert_eq!(device_tokens(), Tokens::default(), "nor on the device");
    screen.answer(&prompt, false).await;
    screen.until("attention", Some("not_paired")).await;
    assert_eq!(pc_token(), None);
    assert_eq!(device_tokens(), Tokens::default());
    assert_eq!(clock.unix_ms(), before, "no time from a link without trust");

    // It is opened again, and now a button is pressed. After a no the core does
    // not ask again for a minute, so the test restarts the core's side.
    link.abort();
    let link = start_core();
    open_pairing(&on_pc, NOW_MS).expect("pairing opened");
    let prompt = screen.until("pairing", None).await;
    screen.answer(&prompt, true).await;
    let (_online, time) = screen.until_with_time("online", None).await;
    let told = json!({"time_ms": NOW_MS, "utc_offset_min": -480});
    assert_eq!(time, Some(told), "the PC's time reached the screen");
    let token = pc_token();
    assert!(token.is_some(), "stored on the PC");
    let paired = Tokens {
        stored: token,
        pending: None,
    };
    let settled = async {
        while device_tokens() != paired {
            sleep(Duration::from_millis(10)).await;
        }
    };
    timeout(WAIT, settled).await.expect("stored on the device");
    assert_eq!(clock.unix_ms(), NOW_MS);
    assert_eq!(clock.utc_offset_min(), Some(-480));

    // The agent restarts: offline, and then online with no press.
    drop(agent);
    screen.until("offline", None).await;
    let agent = Agent::start(&address, &on_pc).await;
    screen.until("online", None).await;

    // Unpaired on the PC: the device says so and keeps what it holds.
    drop(agent);
    sidething_agent::config::remove_token(&on_pc).expect("unpaired");
    let _agent = Agent::start(&address, &on_pc).await;
    screen.until("attention", Some("not_paired")).await;
    assert_eq!(device_tokens(), paired);
    link.abort();
}
