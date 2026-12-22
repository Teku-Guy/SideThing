//! The server, tested the way the device core meets it: through its WebSocket,
//! on a loopback address, with a clock and a token store the test owns.

use super::{is_wildcard, parse_listen, Log, Server, Settings, TokenStore, Waits, MAX_LINKS};
use crate::clock::Clock;
use crate::config::{self, is_token, ConfigFile};
use crate::testutil::TempDir;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use sidething_protocol::Token;
use std::fs;
use std::io;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::net::TcpStream;
use tokio::task::JoinHandle;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::HeaderValue;
use tokio_tungstenite::tungstenite::{Error as WsError, Message};
use tokio_tungstenite::{client_async, WebSocketStream};

const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const WRONG: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdee";
const NOW_MS: u64 = 1_766_140_000_123;
const OFFSET_MIN: i32 = -480;

/// Longer than anything here takes, so a test that waits for it has failed.
const TOO_LONG: Duration = Duration::from_secs(10);

struct FixedClock;

impl Clock for FixedClock {
    fn now_ms(&self) -> u64 {
        NOW_MS
    }
    fn utc_offset_min(&self) -> i32 {
        OFFSET_MIN
    }
}

/// Keeps what it is given, or fails every time.
struct Kept {
    tokens: Arc<Mutex<Vec<String>>>,
    fails: bool,
}

impl TokenStore for Kept {
    fn store(&self, token: &Token) -> io::Result<()> {
        if self.fails {
            return Err(io::Error::other("the disk is full"));
        }
        self.tokens.lock().unwrap().push(token.expose().to_string());
        Ok(())
    }
}

/// A running server and everything it wrote down.
struct Agent {
    address: SocketAddr,
    lines: Arc<Mutex<Vec<String>>>,
    stored: Arc<Mutex<Vec<String>>>,
    running: JoinHandle<()>,
}

impl Drop for Agent {
    fn drop(&mut self) {
        self.running.abort();
    }
}

#[derive(Default)]
struct Setup {
    token: Option<&'static str>,
    store_fails: bool,
    file: Option<PathBuf>,
    waits: Option<Waits>,
}

impl Agent {
    async fn paired() -> Agent {
        Agent::start(Setup {
            token: Some(TOKEN),
            ..Setup::default()
        })
        .await
    }

    async fn unpaired() -> Agent {
        Agent::start(Setup::default()).await
    }

    async fn start(setup: Setup) -> Agent {
        let lines = Arc::new(Mutex::new(Vec::new()));
        let stored = Arc::new(Mutex::new(Vec::new()));
        let keep = Arc::clone(&lines);
        let log: Log = Arc::new(move |line: &str| keep.lock().unwrap().push(line.to_string()));
        let store: Box<dyn TokenStore> = match setup.file {
            Some(path) => Box::new(ConfigFile::new(path)),
            None => Box::new(Kept {
                tokens: Arc::clone(&stored),
                fails: setup.store_fails,
            }),
        };
        let settings = Settings {
            rig: "desktop".to_string(),
            version: "9.9.9".to_string(),
            token: setup.token.map(Token::new),
            store,
            clock: Box::new(FixedClock),
            log,
            waits: setup.waits.unwrap_or_default(),
        };
        let server = Server::bind("127.0.0.1:0".parse().unwrap(), settings)
            .await
            .unwrap();
        let address = server.local_addr().unwrap();
        Agent {
            address,
            lines,
            stored,
            running: tokio::spawn(server.run()),
        }
    }

    async fn connect(&self) -> Client {
        self.try_connect("/ws", None).await.unwrap()
    }

    async fn try_connect(&self, path: &str, origin: Option<&str>) -> Result<Client, WsError> {
        let url = format!("ws://{}{path}", self.address);
        let mut request = url.into_client_request().unwrap();
        if let Some(origin) = origin {
            let origin = HeaderValue::from_str(origin).unwrap();
            request.headers_mut().insert("Origin", origin);
        }
        let stream = TcpStream::connect(self.address).await.unwrap();
        let (socket, _) = client_async(request, stream).await?;
        Ok(Client { socket })
    }

    fn log(&self) -> String {
        self.lines.lock().unwrap().join("\n")
    }

    fn stored(&self) -> Vec<String> {
        self.stored.lock().unwrap().clone()
    }
}

/// The device core's side of a link.
struct Client {
    socket: WebSocketStream<TcpStream>,
}

impl Client {
    async fn send_text(&mut self, text: &str) {
        self.socket.send(Message::text(text)).await.unwrap();
    }

    async fn send(&mut self, kind: &str, id: &str, re: Option<&str>, payload: Value) {
        let mut frame =
            json!({"v": 0, "type": kind, "id": id, "ts": 1, "from": "device", "payload": payload});
        if let Some(re) = re {
            frame["re"] = json!(re);
        }
        self.send_text(&frame.to_string()).await;
    }

    async fn hello(&mut self, token: Option<&str>) {
        let mut payload = json!({"role": "core", "version": "0.1.0"});
        if let Some(token) = token {
            payload["token"] = json!(token);
        }
        self.send("hello", "h1", None, payload).await;
    }

    /// The next frame as JSON, or none once the agent has closed the link.
    async fn next(&mut self) -> Option<Value> {
        loop {
            let message = timeout(TOO_LONG, self.socket.next())
                .await
                .expect("the agent neither answered nor closed");
            match message {
                Some(Ok(Message::Text(text))) => {
                    return Some(serde_json::from_str(text.as_str()).unwrap())
                }
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => return None,
                Some(Ok(_)) => {}
            }
        }
    }

    async fn expect(&mut self, kind: &str) -> Value {
        let frame = self.next().await.expect("the link closed instead");
        assert_eq!(frame["type"], kind, "{frame}");
        assert_eq!(frame["v"], 0);
        assert_eq!(frame["from"], "agent:desktop");
        assert_eq!(frame["ts"], NOW_MS);
        frame
    }

    /// An `error` with this code, and then nothing more: the link is closed.
    async fn expect_refusal(&mut self, code: &str, re: Option<&str>) -> Value {
        let error = self.expect("error").await;
        assert_eq!(error["payload"]["code"], code, "{error}");
        assert_eq!(error.get("re").and_then(Value::as_str), re, "{error}");
        assert_eq!(self.next().await, None, "the link stayed open");
        error
    }

    async fn expect_closed(&mut self) {
        assert_eq!(self.next().await, None, "the link stayed open");
    }

    /// Say hello to an agent with no token and return the offer it makes.
    async fn offered(&mut self) -> (String, String) {
        self.hello(None).await;
        let offer = self.expect("pair.offer").await;
        assert_eq!(offer["re"], "h1");
        assert_eq!(offer["payload"]["rig"], "desktop");
        let token = offer["payload"]["token"].as_str().unwrap().to_string();
        assert!(is_token(&token), "an offer holds 64 hex characters");
        (offer["id"].as_str().unwrap().to_string(), token)
    }

    async fn answer(&mut self, offer_id: &str, accepted: bool) {
        let payload = json!({"accepted": accepted});
        self.send("pair.answer", "p1", Some(offer_id), payload)
            .await;
    }
}

fn assert_is_agent_hello(hello: &Value) {
    assert_eq!(hello["re"], "h1");
    let expected = json!({
        "role": "agent",
        "rig": "desktop",
        "version": "9.9.9",
        "time_ms": NOW_MS,
        "utc_offset_min": OFFSET_MIN,
    });
    assert_eq!(hello["payload"], expected, "nothing else, and no token");
}

#[tokio::test]
async fn a_valid_token_gets_hello_with_the_rig_version_and_time() {
    let agent = Agent::paired().await;
    let mut client = agent.connect().await;
    client.hello(Some(TOKEN)).await;
    assert_is_agent_hello(&client.expect("hello").await);
}

#[tokio::test]
async fn a_missing_or_wrong_token_is_refused_and_no_pairing_is_offered() {
    let agent = Agent::paired().await;
    let longer = format!("{TOKEN}0");
    for token in [
        None,
        Some(WRONG),
        Some(""),
        Some(&TOKEN[1..]),
        Some(&longer),
    ] {
        let mut client = agent.connect().await;
        client.hello(token).await;
        let error = client.expect_refusal("unauthorized", Some("h1")).await;
        assert!(!error.to_string().contains(TOKEN), "{error}");
    }
    assert!(agent.stored().is_empty());

    // The right token still works afterwards.
    let mut client = agent.connect().await;
    client.hello(Some(TOKEN)).await;
    client.expect("hello").await;
}

#[tokio::test]
async fn the_first_frame_must_be_hello() {
    for agent in [Agent::paired().await, Agent::unpaired().await] {
        let mut client = agent.connect().await;
        let payload = json!({"action_id": "open-something"});
        client.send("action.run", "r1", None, payload).await;
        client.expect_refusal("unauthorized", Some("r1")).await;
    }
}

#[tokio::test]
async fn bad_json_gets_an_error_and_a_trusted_link_stays_open() {
    let agent = Agent::paired().await;
    let mut client = agent.connect().await;
    client.hello(Some(TOKEN)).await;
    client.expect("hello").await;

    client.send_text("{not json").await;
    let error = client.expect("error").await;
    assert_eq!(error["payload"]["code"], "bad_frame");
    assert_eq!(error.get("re"), None, "bad JSON has no id to answer");

    // A frame that is JSON but not protocol v0 is answered by its id.
    client.send("media.command", "m7", None, json!({})).await;
    let error = client.expect("error").await;
    assert_eq!(error["payload"]["code"], "bad_frame");
    assert_eq!(error["re"], "m7");

    client
        .socket
        .send(Message::binary(vec![1u8, 2, 3]))
        .await
        .unwrap();
    assert_eq!(client.expect("error").await["payload"]["code"], "bad_frame");
}

#[tokio::test]
async fn bad_json_before_hello_gets_an_error_and_the_link_is_closed() {
    for agent in [Agent::paired().await, Agent::unpaired().await] {
        let mut client = agent.connect().await;
        client.send_text("{not json").await;
        client.expect_refusal("bad_frame", None).await;

        let mut client = agent.connect().await;
        client.send("hello", "h9", None, json!({"role": 7})).await;
        client.expect_refusal("bad_frame", Some("h9")).await;
        assert!(agent.stored().is_empty());
    }
}

#[tokio::test]
async fn unknown_types_are_ignored_and_logged_on_a_trusted_link() {
    let agent = Agent::paired().await;
    let mut client = agent.connect().await;
    client.hello(Some(TOKEN)).await;
    client.expect("hello").await;

    client.send("notify", "n1", None, json!({"app": "x"})).await;
    // The answer to the next bad frame shows the link is still read in order.
    client.send_text("[]").await;
    assert_eq!(client.expect("error").await["payload"]["code"], "bad_frame");
    assert!(agent.log().contains("unknown type \"notify\""));
}

#[tokio::test]
async fn an_unpaired_agent_offers_a_token_and_stores_it_when_the_device_accepts() {
    let agent = Agent::unpaired().await;
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    assert!(agent.stored().is_empty(), "nothing is stored on the offer");

    client.answer(&offer_id, true).await;
    assert_is_agent_hello(&client.expect("hello").await);
    assert_eq!(agent.stored(), [token.as_str()]);

    // From now on that token is the only way in, and nothing more is offered.
    let mut again = agent.connect().await;
    again.hello(Some(&token)).await;
    again.expect("hello").await;
    let mut stranger = agent.connect().await;
    stranger.hello(None).await;
    stranger.expect_refusal("unauthorized", Some("h1")).await;
    assert_eq!(agent.stored().len(), 1);
}

#[tokio::test]
async fn a_token_the_device_brings_to_an_unpaired_agent_is_not_taken() {
    let agent = Agent::unpaired().await;
    let mut client = agent.connect().await;
    client.hello(Some(TOKEN)).await;
    let offer = client.expect("pair.offer").await;
    assert_ne!(offer["payload"]["token"], TOKEN);
    assert!(agent.stored().is_empty());
}

#[tokio::test]
async fn nothing_is_stored_when_the_device_declines_or_goes_away() {
    let agent = Agent::unpaired().await;

    let mut client = agent.connect().await;
    let (offer_id, first) = client.offered().await;
    client.answer(&offer_id, false).await;
    client.expect_refusal("pairing_declined", Some("p1")).await;

    let mut client = agent.connect().await;
    let (_, second) = client.offered().await;
    drop(client);

    // Still unpaired: the next link is offered a token again, a new one.
    let mut client = agent.connect().await;
    let (_, third) = client.offered().await;
    assert!(first != second && second != third && first != third);
    assert!(agent.stored().is_empty());
}

#[tokio::test]
async fn only_an_answer_to_the_offer_itself_pairs() {
    let agent = Agent::unpaired().await;

    let mut client = agent.connect().await;
    client.offered().await;
    client.answer("not-the-offer", true).await;
    client.expect_refusal("unauthorized", Some("p1")).await;

    let mut client = agent.connect().await;
    client.offered().await;
    let payload = json!({"accepted": true});
    client.send("pair.answer", "p1", None, payload).await;
    client.expect_refusal("unauthorized", Some("p1")).await;

    let mut client = agent.connect().await;
    let (_, token) = client.offered().await;
    // Sending the offered token back is not a press on the device.
    client.hello(Some(&token)).await;
    client.expect_refusal("unauthorized", Some("h1")).await;

    let mut client = agent.connect().await;
    let (offer_id, _) = client.offered().await;
    let payload = json!({"accepted": "yes"});
    client
        .send("pair.answer", "p1", Some(&offer_id), payload)
        .await;
    client.expect_refusal("bad_frame", Some("p1")).await;

    assert!(agent.stored().is_empty());
}

#[tokio::test]
async fn an_offer_is_void_once_another_link_has_paired() {
    let agent = Agent::unpaired().await;
    let mut first = agent.connect().await;
    let mut second = agent.connect().await;
    let (first_offer, first_token) = first.offered().await;
    let (second_offer, second_token) = second.offered().await;

    second.answer(&second_offer, true).await;
    second.expect("hello").await;
    first.answer(&first_offer, true).await;
    first.expect_refusal("unauthorized", Some("p1")).await;

    assert_eq!(agent.stored(), [second_token.as_str()]);
    let mut late = agent.connect().await;
    late.hello(Some(&first_token)).await;
    late.expect_refusal("unauthorized", Some("h1")).await;
}

#[tokio::test]
async fn a_token_that_cannot_be_stored_does_not_pair() {
    let agent = Agent::start(Setup {
        store_fails: true,
        ..Setup::default()
    })
    .await;
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.answer(&offer_id, true).await;
    client.expect_refusal("pairing_failed", Some("p1")).await;

    // The token it could not keep does not open the door either.
    let mut client = agent.connect().await;
    client.hello(Some(&token)).await;
    client.expect("pair.offer").await;
}

#[tokio::test]
async fn pairing_writes_the_token_to_the_local_config_and_only_on_accept() {
    let dir = TempDir::new("server-pairing");
    let path = dir.join("local.toml");
    let before = "# mine\n[agent]\nrig = \"desktop\" # this PC\n\n[device]\nwake_word = \"side\"\n";
    fs::write(&path, before).unwrap();
    let agent = Agent::start(Setup {
        file: Some(path.clone()),
        ..Setup::default()
    })
    .await;

    let mut client = agent.connect().await;
    let (offer_id, _) = client.offered().await;
    client.answer(&offer_id, false).await;
    client.expect_refusal("pairing_declined", Some("p1")).await;
    let mut client = agent.connect().await;
    client.offered().await;
    drop(client);
    assert_eq!(fs::read_to_string(&path).unwrap(), before);

    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    assert_eq!(fs::read_to_string(&path).unwrap(), before);
    client.answer(&offer_id, true).await;
    client.expect("hello").await;

    let after = fs::read_to_string(&path).unwrap();
    assert_eq!(
        config::load(&path).unwrap().token,
        Some(Token::new(&*token))
    );
    let without_token = after.replace(&format!("token = \"{token}\"\n"), "");
    assert_eq!(without_token, before, "every other line is as it was");
}

#[tokio::test]
async fn a_link_that_says_nothing_is_closed() {
    let quick = Waits {
        hello: Duration::from_millis(50),
        pairing: Duration::from_millis(50),
        ..Waits::default()
    };
    let agent = Agent::start(Setup {
        waits: Some(quick),
        ..Setup::default()
    })
    .await;

    let mut silent = agent.connect().await;
    silent.expect_closed().await;

    // No press on the device in time: the offer is gone and nothing is stored.
    let mut client = agent.connect().await;
    let (offer_id, _) = client.offered().await;
    client.expect_closed().await;
    let _ = client
        .socket
        .send(Message::text(
            json!({"v": 0, "type": "pair.answer", "id": "p1", "ts": 1, "from": "device",
                   "re": offer_id, "payload": {"accepted": true}})
            .to_string(),
        ))
        .await;
    tokio::time::sleep(Duration::from_millis(50)).await;
    assert!(agent.stored().is_empty());
}

#[tokio::test]
async fn only_the_ws_path_is_served_and_a_browser_is_turned_away() {
    let agent = Agent::unpaired().await;
    let status = |refused: Result<Client, WsError>| match refused {
        Err(WsError::Http(response)) => response.status().as_u16(),
        Err(other) => panic!("refused, but not over HTTP: {other}"),
        Ok(_) => panic!("the link was accepted"),
    };
    for path in ["/", "/ws/", "/other", "/ws2"] {
        assert_eq!(status(agent.try_connect(path, None).await), 404, "{path}");
    }
    let origin = Some("http://example.local");
    assert_eq!(status(agent.try_connect("/ws", origin).await), 403);
    assert_eq!(status(agent.try_connect("/ws", Some("null")).await), 403);
    assert!(agent.stored().is_empty());

    // A query does not change the path.
    let mut client = agent.try_connect("/ws?x=1", None).await.unwrap();
    client.offered().await;
}

#[tokio::test]
async fn a_frame_over_the_size_limit_closes_the_link() {
    let agent = Agent::paired().await;
    let mut client = agent.connect().await;
    client.hello(Some(TOKEN)).await;
    client.expect("hello").await;
    let _ = client
        .socket
        .send(Message::text("x".repeat(super::MAX_FRAME_BYTES + 1)))
        .await;
    client.expect_closed().await;
}

#[tokio::test]
async fn links_past_the_limit_are_dropped_and_the_place_comes_back() {
    let agent = Agent::paired().await;
    let mut open = Vec::new();
    for _ in 0..MAX_LINKS {
        let mut client = agent.connect().await;
        client.hello(Some(TOKEN)).await;
        client.expect("hello").await;
        open.push(client);
    }
    assert!(agent.try_connect("/ws", None).await.is_err());

    open.pop();
    // The agent notices the closed link a moment later.
    for attempt in 0.. {
        if let Ok(mut client) = agent.try_connect("/ws", None).await {
            client.hello(Some(TOKEN)).await;
            client.expect("hello").await;
            break;
        }
        assert!(attempt < 100, "the place never came back");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

#[tokio::test]
async fn the_token_never_reaches_the_log() {
    let agent = Agent::unpaired().await;
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.answer(&offer_id, true).await;
    client.expect("hello").await;

    let mut wrong = agent.connect().await;
    wrong.hello(Some(WRONG)).await;
    wrong.expect_refusal("unauthorized", Some("h1")).await;
    // A frame the agent cannot read, with a token in it.
    let mut broken = agent.connect().await;
    broken
        .send_text(&format!(
            r#"{{"v":0,"type":"hello","id":"h1","ts":1,"from":"{WRONG}","payload":{{}}}}"#
        ))
        .await;
    broken.expect_refusal("bad_frame", Some("h1")).await;
    let mut right = agent.connect().await;
    right.hello(Some(&token)).await;
    right.expect("hello").await;

    let log = agent.log();
    for line in ["offered to pair", "paired:", "refused:", "connected:"] {
        assert!(log.contains(line), "{log:?} lacks {line:?}");
    }
    assert!(!log.contains(&token), "the token is in the log");
    assert!(!log.contains(WRONG), "a guessed token is in the log");
}

#[test]
fn a_listen_address_is_one_real_address_and_a_port() {
    for (text, address) in [
        ("127.0.0.1:7420", "127.0.0.1:7420"),
        ("[::1]:7420", "[::1]:7420"),
        ("192.0.2.10:7420", "192.0.2.10:7420"),
    ] {
        assert_eq!(parse_listen(text), Ok(address.parse().unwrap()));
    }
    for text in [
        "",
        "7420",
        "127.0.0.1",
        "localhost:7420",
        "example.local:7420",
        "<desktop-usb-ip>:7420",
        "127.0.0.1:0",
        "ws://127.0.0.1:7420",
        " 127.0.0.1:7420",
    ] {
        let problem = parse_listen(text).unwrap_err();
        assert!(!problem.contains("refusing"), "{text:?}: {problem}");
    }
}

#[test]
fn binding_to_every_network_is_refused_with_a_clear_error() {
    for text in [
        "0.0.0.0:7420",
        "[::]:7420",
        "[::ffff:0.0.0.0]:7420",
        "0.0.0.0:0",
    ] {
        let problem = parse_listen(text).unwrap_err();
        for part in ["refusing to listen on", "every network", "USB link"] {
            assert!(
                problem.contains(part),
                "{text:?}: {problem:?} lacks {part:?}"
            );
        }
    }
    assert!(!is_wildcard("127.0.0.1".parse().unwrap()));
    assert!(!is_wildcard("::1".parse().unwrap()));
}

#[tokio::test]
async fn the_server_itself_refuses_a_wildcard_and_binds_only_what_it_is_given() {
    let settings = || Settings {
        rig: "desktop".to_string(),
        version: "9.9.9".to_string(),
        token: None,
        store: Box::new(Kept {
            tokens: Arc::default(),
            fails: false,
        }),
        clock: Box::new(FixedClock),
        log: Arc::new(|_: &str| {}),
        waits: Waits::default(),
    };
    for address in ["0.0.0.0:0", "[::]:0", "[::ffff:0.0.0.0]:0"] {
        let refused = Server::bind(address.parse().unwrap(), settings()).await;
        let error = refused.err().expect("a wildcard was bound");
        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
        assert!(error.to_string().contains("refusing to listen on"));
    }

    let server = Server::bind("127.0.0.1:0".parse().unwrap(), settings())
        .await
        .unwrap();
    let bound = server.local_addr().unwrap();
    assert_eq!(bound.ip().to_string(), "127.0.0.1");
    assert!(!server.is_paired());

    let bad_rig = Settings {
        rig: "My Rig".to_string(),
        ..settings()
    };
    let refused = Server::bind("127.0.0.1:0".parse().unwrap(), bad_rig).await;
    assert_eq!(refused.err().unwrap().kind(), io::ErrorKind::InvalidInput);
}
