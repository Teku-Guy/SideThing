//! The server, tested the way the device core meets it: through its WebSocket,
//! on a loopback address, with a clock and a store the test owns.

use super::{
    is_wildcard, parse_listen, Log, Server, Settings, Store, Waits, MAX_FRAME_BYTES, MAX_TRUSTED,
    MAX_UNTRUSTED,
};
use crate::clock::Clock;
use crate::config::{self, ConfigFile};
use crate::testutil::TempDir;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use sidething_protocol::{proof, Nonce, Proof, Prover, Token};
use std::fs;
use std::io;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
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
const CORE_NONCE: &str = "c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0";
const NOW_MS: u64 = 1_766_140_000_123;
const OFFSET_MIN: i32 = -480;

/// Longer than anything here takes, so a test that waits for it has failed.
const TOO_LONG: Duration = Duration::from_secs(10);

fn is_hex64(text: &str) -> bool {
    Token::new(text).is_some()
}

/// A clock the test moves by hand.
struct HandClock(Arc<AtomicU64>);

impl Clock for HandClock {
    fn now_ms(&self) -> u64 {
        self.0.load(Ordering::SeqCst)
    }
    fn utc_offset_min(&self) -> i32 {
        OFFSET_MIN
    }
}

/// A store in memory, with switches for everything that can go wrong.
#[derive(Default)]
struct Memory {
    token: Mutex<Option<String>>,
    kept: Mutex<Vec<String>>,
    open: AtomicBool,
    keep_fails: AtomicBool,
    read_fails: AtomicBool,
}

impl Store for Memory {
    fn token(&self) -> io::Result<Option<Token>> {
        if self.read_fails.load(Ordering::SeqCst) {
            return Err(io::Error::other("the disk is on fire"));
        }
        let token = self.token.lock().unwrap().clone();
        Ok(token.map(|text| Token::new(text).unwrap()))
    }

    fn keep(&self, token: &Token) -> io::Result<()> {
        if self.keep_fails.load(Ordering::SeqCst) {
            return Err(io::Error::other("the disk is full"));
        }
        let text = token.expose().to_string();
        self.kept.lock().unwrap().push(text.clone());
        *self.token.lock().unwrap() = Some(text);
        Ok(())
    }

    fn pairing_open(&self, _now_ms: u64) -> bool {
        self.open.load(Ordering::SeqCst)
    }

    fn close_pairing(&self) {
        self.open.store(false, Ordering::SeqCst);
    }
}

/// A running server and everything it wrote down.
struct Agent {
    address: SocketAddr,
    lines: Arc<Mutex<Vec<String>>>,
    memory: Arc<Memory>,
    now: Arc<AtomicU64>,
    running: JoinHandle<()>,
}

impl Drop for Agent {
    fn drop(&mut self) {
        self.running.abort();
    }
}

fn quick() -> Waits {
    Waits {
        hello: Duration::from_millis(60),
        pairing: Duration::from_millis(60),
        ..Waits::default()
    }
}

impl Agent {
    /// Paired with [`TOKEN`].
    async fn paired() -> Agent {
        let agent = Agent::start(None, Waits::default()).await;
        *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
        agent
    }

    /// No token, and pairing not opened on the PC.
    async fn unpaired() -> Agent {
        Agent::start(None, Waits::default()).await
    }

    /// No token, and the person at the PC has just opened pairing.
    async fn pairing() -> Agent {
        let agent = Agent::unpaired().await;
        agent.memory.open.store(true, Ordering::SeqCst);
        agent
    }

    async fn start(file: Option<PathBuf>, waits: Waits) -> Agent {
        let lines = Arc::new(Mutex::new(Vec::new()));
        let memory = Arc::new(Memory::default());
        let now = Arc::new(AtomicU64::new(NOW_MS));
        let keep = Arc::clone(&lines);
        let log: Log = Arc::new(move |line: &str| keep.lock().unwrap().push(line.to_string()));
        let store: Arc<dyn Store> = match file {
            Some(path) => Arc::new(ConfigFile::new(path)),
            None => Arc::clone(&memory) as Arc<dyn Store>,
        };
        let settings = Settings {
            rig: "desktop".to_string(),
            version: "9.9.9".to_string(),
            store,
            clock: Box::new(HandClock(Arc::clone(&now))),
            log,
            waits,
        };
        let server = Server::bind("127.0.0.1:0".parse().unwrap(), settings)
            .await
            .unwrap();
        let address = server.local_addr().unwrap();
        let running = tokio::spawn(async move { match server.run().await {} });
        Agent {
            address,
            lines,
            memory,
            now,
            running,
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
        Ok(Client {
            socket,
            seen: String::new(),
        })
    }

    /// A link that has proved [`TOKEN`] and been answered.
    async fn trusted(&self) -> Client {
        let mut client = self.connect().await;
        client.login(TOKEN).await.expect("the token was refused");
        client
    }

    fn log(&self) -> String {
        self.lines.lock().unwrap().join("\n")
    }

    fn kept(&self) -> Vec<String> {
        self.memory.kept.lock().unwrap().clone()
    }
}

/// The device core's side of a link.
struct Client {
    socket: WebSocketStream<TcpStream>,
    /// Every frame the agent sent, as it came.
    seen: String,
}

impl Client {
    async fn send_text(&mut self, text: &str) {
        self.socket.send(Message::text(text)).await.unwrap();
    }

    async fn send_as(
        &mut self,
        from: &str,
        kind: &str,
        id: &str,
        re: Option<&str>,
        payload: Value,
    ) {
        let mut frame =
            json!({"v": 0, "type": kind, "id": id, "ts": 1, "from": from, "payload": payload});
        if let Some(re) = re {
            frame["re"] = json!(re);
        }
        self.send_text(&frame.to_string()).await;
    }

    async fn send(&mut self, kind: &str, id: &str, re: Option<&str>, payload: Value) {
        self.send_as("device", kind, id, re, payload).await;
    }

    async fn hello(&mut self) {
        let payload = json!({"role": "core", "version": "0.1.0", "nonce": CORE_NONCE});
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
                    self.seen.push_str(text.as_str());
                    return Some(serde_json::from_str(text.as_str()).unwrap());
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

    /// Whether the agent still reads this link: a bad frame gets its `error`.
    async fn is_served(&mut self) -> bool {
        if self.socket.send(Message::text("[]")).await.is_err() {
            return false;
        }
        self.next()
            .await
            .is_some_and(|frame| frame["type"] == "error")
    }

    /// Read the challenge, check the agent's own proof of `token`, and answer
    /// with the core's.
    async fn prove(&mut self, token: &str, re: &str) {
        let challenge = self.expect("auth.challenge").await;
        assert_eq!(challenge["re"], re, "{challenge}");
        let token = Token::new(token).unwrap();
        let core_nonce = Nonce::new(CORE_NONCE).unwrap();
        let agent_nonce = challenge["payload"]["nonce"].as_str().unwrap();
        let agent_nonce = Nonce::new(agent_nonce).expect("a nonce is 64 hex characters");
        let theirs = Proof::new(challenge["payload"]["proof"].as_str().unwrap()).unwrap();
        let expected = proof(&token, Prover::Agent, &core_nonce, &agent_nonce);
        assert!(theirs == expected, "the agent did not prove the token");
        let ours = proof(&token, Prover::Core, &core_nonce, &agent_nonce);
        let ours = serde_json::to_value(&ours).unwrap();
        let challenge_id = challenge["id"].as_str().unwrap().to_string();
        self.send(
            "auth.proof",
            "x1",
            Some(&challenge_id),
            json!({"proof": ours}),
        )
        .await;
    }

    /// Say hello and prove `token`. The agent's `hello`, or the `error` it
    /// sent instead.
    async fn login(&mut self, token: &str) -> Result<Value, Value> {
        self.hello().await;
        self.prove(token, "h1").await;
        let answer = self.next().await.expect("closed without a word");
        match answer["type"] == "hello" {
            true => Ok(answer),
            false => Err(answer),
        }
    }

    /// Say hello to an agent with pairing open and return the offer it makes.
    async fn offered(&mut self) -> (String, String) {
        self.hello().await;
        let offer = self.expect("pair.offer").await;
        assert_eq!(offer["re"], "h1");
        assert_eq!(offer["payload"]["rig"], "desktop");
        let token = offer["payload"]["token"].as_str().unwrap().to_string();
        assert!(is_hex64(&token), "an offer holds 64 hex characters");
        (offer["id"].as_str().unwrap().to_string(), token)
    }

    async fn answer(&mut self, offer_id: &str, accepted: bool) {
        let payload = json!({"accepted": accepted});
        self.send("pair.answer", "p1", Some(offer_id), payload)
            .await;
    }

    /// The whole of pairing: offer, press, proof, hello. Returns the token.
    async fn pair(&mut self) -> String {
        let (offer_id, token) = self.offered().await;
        self.answer(&offer_id, true).await;
        self.prove(&token, "p1").await;
        assert_is_agent_hello(&self.expect("hello").await);
        token
    }
}

fn assert_is_agent_hello(hello: &Value) {
    assert_eq!(hello["re"], "h1");
    assert_eq!(hello["ts"], NOW_MS);
    let expected = json!({
        "role": "agent",
        "rig": "desktop",
        "version": "9.9.9",
        "time_ms": NOW_MS,
        "utc_offset_min": OFFSET_MIN,
    });
    assert_eq!(hello["payload"], expected, "nothing else, and no token");
}

// The ticket's own criteria.

#[tokio::test]
async fn proving_the_token_gets_hello_with_the_rig_version_and_time() {
    let agent = Agent::paired().await;
    let mut client = agent.connect().await;
    let hello = client.login(TOKEN).await.unwrap();
    assert_is_agent_hello(&hello);
}

/// Item 3: the token is proved, never sent, once a device is paired.
#[tokio::test]
async fn a_paired_link_never_carries_the_token() {
    let agent = Agent::paired().await;
    let mut client = agent.connect().await;
    client.login(TOKEN).await.unwrap();
    assert!(client.is_served().await);
    assert!(client.seen.contains("auth.challenge"));
    assert!(!client.seen.contains(TOKEN), "{}", client.seen);

    // Each link gets its own nonce, so a proof heard on one is no use on another.
    let mut first = agent.connect().await;
    let mut second = agent.connect().await;
    first.hello().await;
    second.hello().await;
    let first = first.expect("auth.challenge").await;
    let second = second.expect("auth.challenge").await;
    assert_ne!(first["payload"]["nonce"], second["payload"]["nonce"]);
    assert_ne!(first["payload"]["proof"], second["payload"]["proof"]);
}

/// Item 3: without the token there is no proof.
#[tokio::test]
async fn a_wrong_or_missing_proof_is_refused() {
    let agent = Agent::paired().await;

    // The agent's proof cannot be checked with another token, so build ours
    // from the challenge by hand.
    let mut client = agent.connect().await;
    client.hello().await;
    let challenge = client.expect("auth.challenge").await;
    let id = challenge["id"].as_str().unwrap().to_string();
    let agent_nonce = Nonce::new(challenge["payload"]["nonce"].as_str().unwrap()).unwrap();
    let core_nonce = Nonce::new(CORE_NONCE).unwrap();
    let wrong = proof(
        &Token::new(WRONG).unwrap(),
        Prover::Core,
        &core_nonce,
        &agent_nonce,
    );
    let payload = json!({"proof": serde_json::to_value(&wrong).unwrap()});
    client.send("auth.proof", "x1", Some(&id), payload).await;
    client.expect_refusal("unauthorized", Some("x1")).await;

    // The agent's own proof, sent back to it.
    let mut client = agent.connect().await;
    client.hello().await;
    let challenge = client.expect("auth.challenge").await;
    let id = challenge["id"].as_str().unwrap().to_string();
    let payload = json!({"proof": challenge["payload"]["proof"]});
    client.send("auth.proof", "x1", Some(&id), payload).await;
    client.expect_refusal("unauthorized", Some("x1")).await;

    // The right proof, but not as the answer to this challenge.
    let right = |challenge: &Value| {
        let agent_nonce = Nonce::new(challenge["payload"]["nonce"].as_str().unwrap()).unwrap();
        let token = Token::new(TOKEN).unwrap();
        serde_json::to_value(proof(&token, Prover::Core, &core_nonce, &agent_nonce)).unwrap()
    };
    let mut client = agent.connect().await;
    client.hello().await;
    let challenge = client.expect("auth.challenge").await;
    let payload = json!({"proof": right(&challenge)});
    client.send("auth.proof", "x1", None, payload).await;
    client.expect_refusal("unauthorized", Some("x1")).await;

    // Something else where the proof belongs.
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect("auth.challenge").await;
    let payload = json!({"action_id": "open-something"});
    client.send("action.run", "r1", None, payload).await;
    client.expect_refusal("unauthorized", Some("r1")).await;

    // And the right one still works afterwards.
    agent.trusted().await;
    assert!(agent.kept().is_empty());
}

/// Item 10: `role` and `from` of the hello are checked.
#[tokio::test]
async fn the_first_frame_must_be_a_core_hello_from_the_device() {
    for agent in [Agent::paired().await, Agent::pairing().await] {
        let good = json!({"role": "core", "version": "0.1.0", "nonce": CORE_NONCE});
        let no_nonce = json!({"role": "core", "version": "0.1.0"});
        let other_role = json!({"role": "agent", "version": "0.1.0", "nonce": CORE_NONCE});
        for (from, kind, payload) in [
            (
                "device",
                "action.run",
                json!({"action_id": "open-something"}),
            ),
            ("device", "hello", no_nonce),
            ("device", "hello", other_role),
            ("ui", "hello", good.clone()),
            ("agent:desktop", "hello", good),
        ] {
            let mut client = agent.connect().await;
            client.send_as(from, kind, "r1", None, payload).await;
            client.expect_refusal("unauthorized", Some("r1")).await;
        }
        assert!(agent.kept().is_empty());
    }
}

#[tokio::test]
async fn bad_json_gets_an_error_and_a_trusted_link_stays_open() {
    let agent = Agent::paired().await;
    let mut client = agent.trusted().await;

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
    for agent in [Agent::paired().await, Agent::pairing().await] {
        let mut client = agent.connect().await;
        client.send_text("{not json").await;
        client.expect_refusal("bad_frame", None).await;

        let mut client = agent.connect().await;
        client.send("hello", "h9", None, json!({"role": 7})).await;
        client.expect_refusal("bad_frame", Some("h9")).await;
        assert!(agent.kept().is_empty());
    }
}

#[tokio::test]
async fn unknown_types_are_ignored_and_logged_on_a_trusted_link() {
    let agent = Agent::paired().await;
    let mut client = agent.trusted().await;
    client.send("notify", "n1", None, json!({"app": "x"})).await;
    // The answer to the next bad frame shows the link is still read in order.
    assert!(client.is_served().await);
    assert!(agent.log().contains("unknown type \"notify\""));
}

// Item 1: pairing only while the person at the PC has opened it.

#[tokio::test]
async fn an_unpaired_agent_offers_nothing_until_pairing_is_opened_on_the_pc() {
    let agent = Agent::unpaired().await;
    for _ in 0..3 {
        let mut client = agent.connect().await;
        client.hello().await;
        let error = client.expect_refusal("not_paired", Some("h1")).await;
        assert!(!client.seen.contains("pair.offer"));
        assert!(!client.seen.contains("\"token\""), "{error}");
    }

    agent.memory.open.store(true, Ordering::SeqCst);
    let mut client = agent.connect().await;
    let token = client.pair().await;
    assert_eq!(agent.kept(), [token.as_str()]);
    assert!(
        !agent.memory.open.load(Ordering::SeqCst),
        "pairing is closed again"
    );

    // Paired now: no more offers, whoever asks.
    agent.memory.open.store(true, Ordering::SeqCst);
    let mut stranger = agent.connect().await;
    stranger.hello().await;
    stranger.expect("auth.challenge").await;
    assert_eq!(agent.kept().len(), 1);
}

#[tokio::test]
async fn pairing_stores_the_token_only_once_the_device_has_proved_it() {
    let agent = Agent::pairing().await;
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    assert!(agent.kept().is_empty(), "nothing is stored on the offer");

    client.answer(&offer_id, true).await;
    let challenge = client.expect("auth.challenge").await;
    assert_eq!(challenge["re"], "p1");
    assert!(agent.kept().is_empty(), "nor on the press alone");

    // A proof made with some other token is not the device's.
    let payload = json!({"proof": "5e".repeat(32)});
    let id = challenge["id"].as_str().unwrap().to_string();
    client.send("auth.proof", "x1", Some(&id), payload).await;
    client.expect_refusal("unauthorized", Some("x1")).await;
    assert!(agent.kept().is_empty());

    // The device comes back and proves the one it was given.
    let mut client = agent.connect().await;
    assert_is_agent_hello(&client.login(&token).await.unwrap());
    assert_eq!(agent.kept(), [token.as_str()]);
}

#[tokio::test]
async fn nothing_is_stored_when_the_device_declines_or_goes_away() {
    let agent = Agent::pairing().await;

    let mut client = agent.connect().await;
    let (_, first) = client.offered().await;
    drop(client);

    // Still open: the next link is offered a token again, a new one.
    let mut client = wait_for_offer(&agent).await;
    let (offer_id, second) = client.1.clone();
    assert_ne!(first, second);
    client.0.answer(&offer_id, false).await;
    client
        .0
        .expect_refusal("pairing_declined", Some("p1"))
        .await;

    // "No" on the device closes pairing on the PC as well.
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;
    assert!(agent.kept().is_empty());
}

/// The agent notices a dropped link a moment later, so ask until it offers.
async fn wait_for_offer(agent: &Agent) -> (Client, (String, String)) {
    for _ in 0..200 {
        let mut client = agent.connect().await;
        client.hello().await;
        let frame = client.next().await.expect("closed without a word");
        if frame["type"] == "pair.offer" {
            let id = frame["id"].as_str().unwrap().to_string();
            let token = frame["payload"]["token"].as_str().unwrap().to_string();
            return (client, (id, token));
        }
        assert_eq!(frame["payload"]["code"], "pairing_busy", "{frame}");
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("the offer of a closed link was never given up");
}

#[tokio::test]
async fn one_pairing_offer_is_out_at_a_time() {
    let agent = Agent::pairing().await;
    let mut first = agent.connect().await;
    let (offer_id, token) = first.offered().await;

    for _ in 0..3 {
        let mut second = agent.connect().await;
        second.hello().await;
        second.expect_refusal("pairing_busy", Some("h1")).await;
        assert!(!second.seen.contains("\"token\""));
    }

    // The first link was not pushed out by the others, and still pairs.
    first.answer(&offer_id, true).await;
    first.prove(&token, "p1").await;
    first.expect("hello").await;
    assert_eq!(agent.kept(), [token.as_str()]);
}

#[tokio::test]
async fn only_an_answer_to_the_offer_itself_pairs() {
    let agent = Agent::pairing().await;

    let (mut client, _) = wait_for_offer(&agent).await;
    client.answer("not-the-offer", true).await;
    client.expect_refusal("unauthorized", Some("p1")).await;

    let (mut client, _) = wait_for_offer(&agent).await;
    let payload = json!({"accepted": true});
    client.send("pair.answer", "p1", None, payload).await;
    client.expect_refusal("unauthorized", Some("p1")).await;

    let (mut client, (offer_id, _)) = wait_for_offer(&agent).await;
    let payload = json!({"accepted": "yes"});
    client
        .send("pair.answer", "p1", Some(&offer_id), payload)
        .await;
    client.expect_refusal("bad_frame", Some("p1")).await;

    assert!(agent.kept().is_empty());
}

// Item 5: a link lost in the middle of pairing.

#[tokio::test]
async fn a_link_lost_after_the_press_is_made_good_on_the_next_one() {
    let agent = Agent::pairing().await;
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.answer(&offer_id, true).await;
    client.expect("auth.challenge").await;
    drop(client);
    assert!(agent.kept().is_empty());

    // The device stored the token at the press, so it simply proves it.
    let mut client = agent.connect().await;
    assert_is_agent_hello(&client.login(&token).await.unwrap());
    assert_eq!(agent.kept(), [token.as_str()]);
    assert!(agent.log().contains("paired:"));
}

#[tokio::test]
async fn an_accepted_token_that_is_never_proved_is_forgotten() {
    let waits = Waits {
        pairing: Duration::from_secs(120),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open.store(true, Ordering::SeqCst);
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.answer(&offer_id, true).await;
    client.expect("auth.challenge").await;
    drop(client);

    // Two minutes and a bit later, with pairing closed again on the PC.
    agent.now.fetch_add(120_001, Ordering::SeqCst);
    agent.memory.open.store(false, Ordering::SeqCst);
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;
    assert!(agent.kept().is_empty());
    assert!(!agent.log().contains(&token));
}

#[tokio::test]
async fn no_press_in_time_voids_the_offer() {
    let agent = Agent::start(None, quick()).await;
    agent.memory.open.store(true, Ordering::SeqCst);
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.expect_closed().await;
    let late = json!({"v": 0, "type": "pair.answer", "id": "p1", "ts": 1, "from": "device",
                      "re": offer_id, "payload": {"accepted": true}});
    let _ = client.socket.send(Message::text(late.to_string())).await;

    agent.memory.open.store(false, Ordering::SeqCst);
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;
    assert!(agent.kept().is_empty());
    assert!(!agent.log().contains(&token));
}

// Item 9: what went wrong on the PC stays on the PC.

#[tokio::test]
async fn a_peer_is_not_told_what_went_wrong_on_the_pc() {
    let agent = Agent::pairing().await;
    agent.memory.keep_fails.store(true, Ordering::SeqCst);
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.answer(&offer_id, true).await;
    client.prove(&token, "p1").await;
    let error = client.expect_refusal("pairing_failed", Some("x1")).await;
    assert!(!error.to_string().contains("disk"), "{error}");
    assert!(agent.log().contains("the disk is full"));
    assert!(agent.kept().is_empty());

    // It works once the disk does: the device still holds the token.
    agent.memory.keep_fails.store(false, Ordering::SeqCst);
    let mut client = agent.connect().await;
    client.login(&token).await.unwrap();
    assert_eq!(agent.kept(), [token.as_str()]);

    // A config that cannot be read is not the same as "not paired".
    agent.memory.read_fails.store(true, Ordering::SeqCst);
    let mut client = agent.connect().await;
    client.hello().await;
    let error = client.expect_refusal("unavailable", Some("h1")).await;
    assert!(!error.to_string().contains("fire"), "{error}");
    assert!(agent.log().contains("the disk is on fire"));

    // Nor does a bad frame get its details back before the link is trusted.
    agent.memory.read_fails.store(false, Ordering::SeqCst);
    let mut client = agent.connect().await;
    client.send("hello", "h9", None, json!({"role": 7})).await;
    let error = client.expect_refusal("bad_frame", Some("h9")).await;
    assert_eq!(
        error["payload"]["message"],
        "the frame is not valid protocol v0"
    );
}

// Items 6 and 8: the config file.

#[tokio::test]
async fn pairing_writes_the_token_to_the_local_config_and_only_when_proved() {
    let dir = TempDir::new("server-pairing");
    let path = dir.join("local.toml");
    let before = "# mine\n[agent]\nrig = \"desktop\" # this PC\n\n[device]\nwake_word = \"side\"\n";
    fs::write(&path, before).unwrap();
    let agent = Agent::start(Some(path.clone()), Waits::default()).await;

    // Nobody opened pairing.
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;

    // Opened too long ago.
    config::open_pairing(&path, NOW_MS - config::PAIRING_OPEN_MS - 1).unwrap();
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;

    config::open_pairing(&path, NOW_MS - 1_000).unwrap();
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.answer(&offer_id, true).await;
    assert_eq!(fs::read_to_string(&path).unwrap(), before);
    client.prove(&token, "p1").await;
    client.expect("hello").await;

    let after = fs::read_to_string(&path).unwrap();
    assert_eq!(config::token_at(&path).unwrap(), Token::new(&*token));
    let without_token = after.replace(&format!("token = \"{token}\"\n"), "");
    assert_eq!(without_token, before, "every other line is as it was");
    assert!(
        !config::pairing_is_open(&path, NOW_MS),
        "pairing is closed again"
    );
    assert_eq!(
        fs::read_dir(dir.path()).unwrap().count(),
        1,
        "only the config"
    );
}

#[tokio::test]
async fn taking_the_token_out_of_the_config_unpairs_without_a_restart() {
    let dir = TempDir::new("server-unpair");
    let path = dir.join("local.toml");
    fs::write(&path, format!("[agent]\ntoken = \"{TOKEN}\"\n")).unwrap();
    let agent = Agent::start(Some(path.clone()), Waits::default()).await;
    agent.trusted().await;

    assert!(config::remove_token(&path).unwrap());
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;

    // And a token that changes on disk is the one that counts from then on.
    fs::write(&path, format!("[agent]\ntoken = \"{WRONG}\"\n")).unwrap();
    let mut client = agent.connect().await;
    client.login(WRONG).await.unwrap();

    // A config that no longer reads is not treated as "no token".
    fs::write(&path, "[agent\n").unwrap();
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("unavailable", Some("h1")).await;
}

// Item 2: links that prove nothing cannot keep the device out.

#[tokio::test]
async fn a_link_that_says_nothing_is_closed_after_a_short_wait() {
    assert_eq!(Waits::default().hello, Duration::from_secs(3));
    let agent = Agent::start(None, quick()).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());

    let mut silent = agent.connect().await;
    silent.expect_closed().await;

    // Nor may it stop after the hello and sit on the challenge.
    let mut stalled = agent.connect().await;
    stalled.hello().await;
    stalled.expect("auth.challenge").await;
    stalled.expect_closed().await;
}

#[tokio::test]
async fn links_that_prove_nothing_cannot_keep_the_device_out() {
    // A wait so long that only being pushed out closes a silent link.
    let patient = Waits {
        hello: TOO_LONG * 6,
        ..Waits::default()
    };
    let agent = Agent::start(None, patient).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());

    let mut device = agent.trusted().await;
    let mut silent = Vec::new();
    for _ in 0..MAX_UNTRUSTED * 3 {
        silent.push(agent.connect().await);
    }
    // Some stop half way, holding a challenge.
    for _ in 0..MAX_UNTRUSTED {
        let mut stalled = agent.connect().await;
        stalled.hello().await;
        stalled.expect("auth.challenge").await;
        silent.push(stalled);
    }

    // The device that was there is still served, and a new one gets in.
    assert!(device.is_served().await);
    let mut second = agent.trusted().await;
    assert!(second.is_served().await);
    assert!(device.is_served().await);

    // The oldest of the silent links were closed to make room.
    silent[0].expect_closed().await;
    silent[1].expect_closed().await;
    assert!(agent.log().contains("closed to make room"));
}

// Item 4: dead links do not hold a place.

#[tokio::test]
async fn a_trusted_link_that_goes_quiet_is_pinged_and_then_dropped() {
    let waits = Waits {
        ping: Duration::from_millis(60),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let mut dead = agent.trusted().await;
    let mut alive = agent.trusted().await;

    // `alive` keeps reading, which is what answers a ping. `dead` does not.
    let until = tokio::time::Instant::now() + Duration::from_millis(400);
    let mut pings = 0;
    while let Ok(message) = tokio::time::timeout_at(until, alive.socket.next()).await {
        match message {
            Some(Ok(Message::Ping(_))) => {
                pings += 1;
                // The pong is queued by the read and goes out with this.
                alive.socket.flush().await.unwrap();
            }
            other => panic!("expected only pings, got {other:?}"),
        }
    }
    assert!(pings >= 2, "the quiet link was pinged {pings} times");
    assert!(alive.is_served().await, "a link that answers pings stays");
    assert!(!dead.is_served().await, "a link that does not is dropped");
    assert!(agent.log().contains("no answer to a ping"));
}

#[tokio::test]
async fn a_new_trusted_link_takes_the_place_of_the_oldest() {
    let agent = Agent::paired().await;
    let mut links = Vec::new();
    for _ in 0..MAX_TRUSTED + 1 {
        links.push(agent.trusted().await);
    }
    assert!(!links[0].is_served().await, "the oldest made room");
    for link in &mut links[1..] {
        assert!(link.is_served().await);
    }
}

// The handshake and the socket.

#[tokio::test]
async fn only_the_ws_path_is_served_and_a_browser_is_turned_away() {
    let agent = Agent::pairing().await;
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
    assert!(agent.kept().is_empty());

    // A query does not change the path.
    let mut client = agent.try_connect("/ws?x=1", None).await.unwrap();
    client.offered().await;
}

#[tokio::test]
async fn a_frame_over_the_size_limit_closes_the_link() {
    let agent = Agent::paired().await;
    let mut client = agent.trusted().await;
    let _ = client
        .socket
        .send(Message::text("x".repeat(MAX_FRAME_BYTES + 1)))
        .await;
    client.expect_closed().await;
}

/// Item 3: nobody else can bind the agent's address next to it, even when
/// asking to share. On the Windows this was written on that is refused with
/// or without SO_EXCLUSIVEADDRUSE, so this test holds the result, not the
/// option. Windows still lets another program bind `0.0.0.0` on the same
/// port; links to the agent's own address should keep going to the agent,
/// which is the more exact match (guess).
#[cfg(windows)]
#[tokio::test]
async fn the_address_cannot_be_shared_with_another_program() {
    let agent = Agent::paired().await;
    let thief = tokio::net::TcpSocket::new_v4().unwrap();
    thief.set_reuseaddr(true).unwrap();
    let refused = thief.bind(agent.address);
    assert!(
        refused.is_err(),
        "a second socket bound the agent's address"
    );
}

#[tokio::test]
async fn the_token_never_reaches_the_log() {
    let agent = Agent::pairing().await;
    let mut client = agent.connect().await;
    let token = client.pair().await;

    // A wrong proof, and a frame the agent cannot read with a token in it.
    let mut wrong = agent.connect().await;
    wrong.hello().await;
    let challenge = wrong.expect("auth.challenge").await;
    let id = challenge["id"].as_str().unwrap().to_string();
    let payload = json!({"proof": WRONG});
    wrong.send("auth.proof", "x1", Some(&id), payload).await;
    wrong.expect_refusal("unauthorized", Some("x1")).await;
    let mut broken = agent.connect().await;
    broken
        .send_text(&format!(
            r#"{{"v":0,"type":"hello","id":"h1","ts":1,"from":"{WRONG}","payload":{{}}}}"#
        ))
        .await;
    broken.expect_refusal("bad_frame", Some("h1")).await;
    let mut right = agent.connect().await;
    right.login(&token).await.unwrap();

    let log = agent.log();
    for line in ["offered to pair", "paired:", "refused:", "trusted:"] {
        assert!(log.contains(line), "{log:?} lacks {line:?}");
    }
    assert!(!log.contains(&token), "the token is in the log");
    assert!(!log.contains(WRONG), "a guess is in the log");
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
        store: Arc::new(Memory::default()),
        clock: Box::new(HandClock(Arc::new(AtomicU64::new(NOW_MS)))),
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

    let bad_rig = Settings {
        rig: "My Rig".to_string(),
        ..settings()
    };
    let refused = Server::bind("127.0.0.1:0".parse().unwrap(), bad_rig).await;
    assert_eq!(refused.err().unwrap().kind(), io::ErrorKind::InvalidInput);
}
