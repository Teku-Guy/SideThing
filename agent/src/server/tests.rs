//! The server, tested the way the device core meets it: through its WebSocket,
//! on a loopback address, with a clock and a store the test owns.

use super::{
    is_near, is_own, is_own_address, is_wildcard, parse_listen, AcceptErrors, Accepted, KeepError,
    Log, Opening, Server, Settings, Store, Waits, MAX_ACCEPT_ERRORS, MAX_FRAME_BYTES, MAX_TRUSTED,
    MAX_UNTRUSTED, REFUSALS_LOGGED_PER_MINUTE,
};
use crate::clock::Clock;
use crate::config::{self, ConfigFile};
use crate::media::{self, Media, Player, Reading, Refused};
use crate::testutil::TempDir;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use sidething_protocol::{proof, Nonce, Proof, Prover, Token};
use sidething_protocol::{MediaCommandKind, MediaCommandPayload};
use std::fs;
use std::io;
use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::io::AsyncReadExt;
use tokio::net::{TcpSocket, TcpStream};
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

/// A clock the test sets by hand, and can take the time zone away from.
struct HandClock(Arc<AtomicU64>, Arc<AtomicBool>);

impl Clock for HandClock {
    fn now_ms(&self) -> u64 {
        self.0.load(Ordering::SeqCst)
    }
    fn utc_offset_min(&self) -> Option<i32> {
        (!self.1.load(Ordering::SeqCst)).then_some(OFFSET_MIN)
    }
}

/// A store in memory, with switches for everything that can go wrong.
#[derive(Default)]
struct Memory {
    token: Mutex<Option<String>>,
    kept: Mutex<Vec<String>>,
    /// The id of the pairing that is open, if one is.
    window: Mutex<Option<String>>,
    opened: AtomicU64,
    keep_fails: AtomicBool,
    read_fails: AtomicBool,
    /// This many reads of the token fail, and then they work again.
    reads_to_fail: AtomicU32,
    /// Keeping a token fails before anything is touched, as when the
    /// config's lock is busy: the pairing stays open.
    keep_fails_early: AtomicBool,
    /// How many times a token was asked to be kept.
    keeps: AtomicU32,
    /// The next call to keep a token, and only that one, waits while
    /// `keep_held` is set.
    keep_holds_next: AtomicBool,
    keep_held: AtomicBool,
    /// Keeping a token waits here while this is set, as on a disk that hangs.
    keep_waits: AtomicBool,
    /// Closing a pairing fails, and leaves it open.
    close_fails: AtomicBool,
    /// This many reads of the pairing fail, and then they work again.
    openings_to_fail: AtomicU32,
    /// From this read on, counted from 1, this token is stored and pairing is
    /// closed: another link of the device's has just finished pairing.
    stored_from_read: Mutex<Option<(u32, String)>>,
    /// From this read on, counted from 1, the open pairing is more than two
    /// minutes old.
    old_from_read: AtomicU32,
    /// Every read takes this long, as on a slow disk.
    read_takes_ms: AtomicU64,
    /// From this read on, counted from 1, two reads fail: a look and its
    /// second try.
    fail_two_from_read: AtomicU32,
    /// How many times the store was read.
    reads: AtomicU32,
    /// Reads wait here while this is set, as on a slow disk.
    reads_wait: AtomicBool,
    /// From this read on, counted from 1, a token is stored: another link
    /// finished pairing in between.
    paired_from_read: AtomicU32,
    /// From this read on, counted from 1, pairing is closed.
    closed_from_read: AtomicU32,
}

impl Memory {
    /// What `side-agent-setup pair` does: a new pairing, with a new id.
    fn open(&self) -> String {
        let id = format!("w{}", self.opened.fetch_add(1, Ordering::SeqCst));
        *self.window.lock().unwrap() = Some(id.clone());
        id
    }

    fn is_open(&self) -> bool {
        self.window.lock().unwrap().is_some()
    }

    fn window_exists(&self, window: &str) -> bool {
        self.window.lock().unwrap().as_deref() == Some(window)
    }

    /// What `unpair` does to a pairing: whichever is open is closed.
    fn shut(&self) {
        *self.window.lock().unwrap() = None;
    }
}

impl Memory {
    fn token(&self) -> io::Result<Option<Token>> {
        let read = self.reads.fetch_add(1, Ordering::SeqCst) + 1;
        while self.reads_wait.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(5));
        }
        let from = |at: &AtomicU32| at.load(Ordering::SeqCst);
        if from(&self.paired_from_read) != 0 && read >= from(&self.paired_from_read) {
            *self.token.lock().unwrap() = Some(WRONG.to_string());
        }
        if from(&self.closed_from_read) != 0 && read >= from(&self.closed_from_read) {
            self.shut();
        }
        if let Some((at, token)) = self.stored_from_read.lock().unwrap().clone() {
            if read >= at {
                *self.token.lock().unwrap() = Some(token);
                self.shut();
            }
        }
        let failing = from(&self.fail_two_from_read);
        if failing != 0 && (failing..failing + 2).contains(&read) {
            return Err(io::Error::other("the disk is on fire"));
        }
        let left = self.reads_to_fail.load(Ordering::SeqCst);
        if left > 0 {
            self.reads_to_fail.store(left - 1, Ordering::SeqCst);
        }
        if self.read_fails.load(Ordering::SeqCst) || left > 0 {
            return Err(io::Error::other("the disk is on fire"));
        }
        let token = self.token.lock().unwrap().clone();
        Ok(token.map(|text| Token::new(text).unwrap()))
    }

    /// Just opened, unless a test says it is old by now. How old a pairing
    /// may be at the hello is tested on the files.
    fn opening(&self) -> io::Result<Option<Opening>> {
        let left = self.openings_to_fail.load(Ordering::SeqCst);
        if left > 0 {
            self.openings_to_fail.store(left - 1, Ordering::SeqCst);
            return Err(io::Error::other("the pairing file is locked"));
        }
        let id = self.window.lock().unwrap().clone();
        let old_from = self.old_from_read.load(Ordering::SeqCst);
        let is_old = old_from != 0 && self.reads.load(Ordering::SeqCst) >= old_from;
        let opened_ms = match is_old {
            true => NOW_MS - super::PAIRING_OPEN_MS - 1,
            false => NOW_MS,
        };
        Ok(id.map(|id| Opening { opened_ms, id }))
    }
}

impl Store for Memory {
    fn read(&self) -> (io::Result<Option<Token>>, io::Result<Option<Opening>>) {
        let slow = self.read_takes_ms.load(Ordering::SeqCst);
        std::thread::sleep(Duration::from_millis(slow));
        (self.token(), self.opening())
    }

    /// In the order of the real store: the token, the pairing, closing the
    /// pairing, and only then the write, which is what fails on a full disk.
    fn keep(
        &self,
        token: &Token,
        window: &str,
        wanted: &(dyn Fn() -> bool + Sync),
    ) -> Result<(), KeepError> {
        self.keeps.fetch_add(1, Ordering::SeqCst);
        let held = self.keep_holds_next.swap(false, Ordering::SeqCst);
        while self.keep_waits.load(Ordering::SeqCst)
            || (held && self.keep_held.load(Ordering::SeqCst))
        {
            std::thread::sleep(Duration::from_millis(5));
        }
        if !wanted() {
            return Err(KeepError::NotWanted);
        }
        if self.keep_fails_early.load(Ordering::SeqCst) {
            return Err(KeepError::Failed(io::Error::other("the config is locked")));
        }
        let mut open = self.window.lock().unwrap();
        let mut stored = self.token.lock().unwrap();
        match stored.as_deref() {
            Some(same) if same == token.expose() => return Ok(()),
            Some(_) => return Err(KeepError::AlreadyPaired),
            None => {}
        }
        if open.as_deref() != Some(window) {
            return Err(KeepError::WindowClosed);
        }
        *open = None;
        if self.keep_fails.load(Ordering::SeqCst) {
            return Err(KeepError::Failed(io::Error::other("the disk is full")));
        }
        let text = token.expose().to_string();
        self.kept.lock().unwrap().push(text.clone());
        *stored = Some(text);
        Ok(())
    }

    fn close_pairing(&self, window: &str) -> io::Result<()> {
        if self.close_fails.load(Ordering::SeqCst) {
            return Err(io::Error::other("the pairing file is held open"));
        }
        let mut open = self.window.lock().unwrap();
        if open.as_deref() == Some(window) {
            *open = None;
        }
        Ok(())
    }
}

/// A running server and everything it wrote down.
struct Agent {
    address: SocketAddr,
    lines: Arc<Mutex<Vec<String>>>,
    memory: Arc<Memory>,
    no_zone: Arc<AtomicBool>,
    /// What the agent's clock says, in Unix milliseconds.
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
        agent.memory.open();
        agent
    }

    async fn start(file: Option<PathBuf>, waits: Waits) -> Agent {
        Agent::start_as(file, waits, None).await
    }

    async fn start_as(file: Option<PathBuf>, waits: Waits, own: Option<bool>) -> Agent {
        Agent::start_with(file, waits, own, None).await
    }

    /// Paired, with a player the test fills in.
    async fn playing(player: &Deck) -> Agent {
        let waits = Waits {
            media: Duration::from_millis(10),
            ..Waits::default()
        };
        let mine = player.clone();
        let asked = Duration::from_millis(5);
        let media = media::start(move || Ok(mine.clone()), || NOW_MS, |_: &str| {}, asked);
        let agent = Agent::start_with(None, waits, None, Some(media)).await;
        *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
        agent
    }

    async fn start_with(
        file: Option<PathBuf>,
        waits: Waits,
        own: Option<bool>,
        media: Option<Media>,
    ) -> Agent {
        let lines = Arc::new(Mutex::new(Vec::new()));
        let memory = Arc::new(Memory::default());
        let now = Arc::new(AtomicU64::new(NOW_MS));
        let no_zone = Arc::new(AtomicBool::new(false));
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
            clock: Box::new(HandClock(Arc::clone(&now), Arc::clone(&no_zone))),
            log,
            waits,
            serve_own_addresses: own,
            media,
        };
        let server = Server::bind("127.0.0.1:0".parse().unwrap(), settings)
            .await
            .unwrap();
        let address = server.local_addr().unwrap();
        let running = tokio::spawn(async move {
            server.run().await;
        });
        Agent {
            address,
            lines,
            memory,
            no_zone,
            now,
            running,
        }
    }

    async fn connect(&self) -> Client {
        self.try_connect("/ws", None).await.unwrap()
    }

    /// A link whose source address is `from`, which has to be a loopback
    /// address: `127.0.0.2` stands in for a second machine.
    async fn connect_from(&self, from: &str) -> Client {
        let socket = TcpSocket::new_v4().unwrap();
        let from: IpAddr = from.parse().unwrap();
        socket.bind(SocketAddr::new(from, 0)).unwrap();
        let stream = socket.connect(self.address).await.unwrap();
        let url = format!("ws://{}/ws", self.address);
        let (socket, _) = client_async(url, stream).await.unwrap();
        Client {
            socket,
            seen: String::new(),
            proved: None,
        }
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
            proved: None,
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
    /// The last `auth.proof` payload this side sent.
    proved: Option<Value>,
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
        // The frame it answers is named twice, or not at all.
        assert_eq!(error["payload"].get("re"), error.get("re"), "{error}");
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
        self.answer_challenge(&challenge, token).await;
    }

    /// The second half of [`Client::prove`], for a test that does something
    /// between the challenge and the proof.
    async fn answer_challenge(&mut self, challenge: &Value, token: &str) {
        let token = Token::new(token).unwrap();
        let core_nonce = Nonce::new(CORE_NONCE).unwrap();
        let agent_nonce = challenge["payload"]["nonce"].as_str().unwrap();
        let agent_nonce = Nonce::new(agent_nonce).expect("a nonce is 64 hex characters");
        let theirs = Proof::new(challenge["payload"]["proof"].as_str().unwrap()).unwrap();
        let expected = proof(&token, Prover::Agent, &core_nonce, &agent_nonce);
        assert!(theirs == expected, "the agent did not prove the token");
        let ours = proof(&token, Prover::Core, &core_nonce, &agent_nonce);
        let ours = serde_json::to_value(&ours).unwrap();
        self.proved = Some(json!({"proof": ours.clone()}));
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

/// A PC that cannot tell its time zone says nothing about it, not "UTC".
#[tokio::test]
async fn the_utc_offset_is_left_out_when_the_pc_cannot_tell() {
    let agent = Agent::paired().await;
    agent.no_zone.store(true, Ordering::SeqCst);
    let mut client = agent.connect().await;
    let hello = client.login(TOKEN).await.unwrap();
    assert_eq!(hello["payload"]["time_ms"], NOW_MS);
    assert_eq!(hello["payload"].get("utc_offset_min"), None, "{hello}");
}

/// An agent that tells the time this often, paired with [`TOKEN`].
async fn telling_the_time(every: Duration) -> Agent {
    let waits = Waits {
        time: every,
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    agent
}

/// The device's clock drifts and the PC's may be corrected, so the time is
/// sent again and again, each time as the PC has it then.
#[tokio::test]
async fn a_trusted_link_is_told_the_time_every_interval() {
    assert_eq!(Waits::default().time, Duration::from_secs(60));
    let every = Duration::from_millis(150);
    let agent = telling_the_time(every).await;
    let mut client = agent.connect().await;
    let hello = client.login(TOKEN).await.unwrap();
    let began = tokio::time::Instant::now();

    // The clock moves on after the hello: the frame carries the new time.
    agent.now.store(NOW_MS + 60_000, Ordering::SeqCst);
    let first = client.expect("time.now").await;
    assert!(began.elapsed() >= every / 2, "the first one came at once");
    assert_eq!(first["ts"], NOW_MS + 60_000);
    assert_eq!(first.get("re"), None, "{first}");
    assert_ne!(first["id"], hello["id"]);
    let expected = json!({"time_ms": NOW_MS + 60_000, "utc_offset_min": OFFSET_MIN});
    assert_eq!(first["payload"], expected, "nothing else, and no `rough`");

    agent.now.store(NOW_MS + 120_000, Ordering::SeqCst);
    let second = client.expect("time.now").await;
    assert!(
        began.elapsed() >= every * 3 / 2,
        "the second one came early"
    );
    let expected = json!({"time_ms": NOW_MS + 120_000, "utc_offset_min": OFFSET_MIN});
    assert_eq!(second["payload"], expected);
    assert_ne!(second["id"], first["id"]);
    assert!(client.is_served().await);
}

/// The time is for a device that proved the token, and for nobody before.
#[tokio::test]
async fn a_link_that_is_not_trusted_is_not_told_the_time() {
    let every = Duration::from_millis(40);
    let agent = telling_the_time(every).await;

    // One link has said nothing yet, and one has not answered the challenge.
    let mut silent = agent.connect().await;
    let mut asked = agent.connect().await;
    asked.hello().await;
    let challenge = asked.expect("auth.challenge").await;
    for client in [&mut silent, &mut asked] {
        let heard = timeout(every * 6, client.socket.next()).await;
        assert!(heard.is_err(), "heard {heard:?} before trust");
    }

    // Once it has proved the token it is told, an interval after the hello.
    asked.answer_challenge(&challenge, TOKEN).await;
    assert_is_agent_hello(&asked.expect("hello").await);
    asked.expect("time.now").await;
    assert!(!asked.seen.contains(TOKEN));
}

/// As in the hello: no zone is better than a zone the PC is not in.
#[tokio::test]
async fn the_time_leaves_the_utc_offset_out_when_the_pc_cannot_tell() {
    let agent = telling_the_time(Duration::from_millis(80)).await;
    let mut client = agent.trusted().await;
    agent.no_zone.store(true, Ordering::SeqCst);
    let told = client.expect("time.now").await;
    assert_eq!(told["payload"], json!({"time_ms": NOW_MS}), "{told}");
}

/// A command as the player was given it.
type Given = (MediaCommandKind, Option<f64>);

/// A player the test fills in, in place of Windows.
#[derive(Clone, Default)]
struct Deck {
    now: Arc<Mutex<Option<Reading>>>,
    got: Arc<Mutex<Vec<Given>>>,
    /// The PC's volume, or none on a PC whose volume nobody can reach.
    level: Arc<Mutex<Option<u8>>>,
}

impl Deck {
    fn with(title: &str) -> Deck {
        let deck = Deck::default();
        *deck.now.lock().unwrap() = Some(Reading {
            app_id: "chrome.exe".to_string(),
            title: title.to_string(),
            artist: "Somebody".to_string(),
            position_ms: 1_000,
            duration_ms: 60_000,
            playing: false,
            can_seek: true,
            art: None,
        });
        deck
    }
}

impl Player for Deck {
    fn read(&mut self) -> Result<Option<Reading>, String> {
        Ok(self.now.lock().unwrap().clone())
    }
    fn volume(&mut self) -> Option<u8> {
        *self.level.lock().unwrap()
    }
    fn act(&mut self, command: &MediaCommandPayload) -> Result<(), Refused> {
        if command.command == MediaCommandKind::Volume {
            let mut level = self.level.lock().unwrap();
            if level.is_none() {
                return Err(Refused::Unsupported);
            }
            *level = media::volume_pct(command);
            return Ok(());
        }
        let mut now = self.now.lock().unwrap();
        let Some(reading) = now.as_mut() else {
            return Err(Refused::NoPlayer);
        };
        if command.command == MediaCommandKind::PlayPause {
            reading.playing = !reading.playing;
        }
        self.got
            .lock()
            .unwrap()
            .push((command.command, command.value));
        Ok(())
    }
}

/// What plays is told to a link once it is trusted, and again when it changes.
#[tokio::test]
async fn a_trusted_link_is_told_what_plays_and_what_changes() {
    let deck = Deck::with("A video");
    let agent = Agent::playing(&deck).await;
    // Give the player's thread its first look.
    tokio::time::sleep(Duration::from_millis(50)).await;
    let mut client = agent.trusted().await;
    let first = client.expect("media.state").await;
    assert_eq!(first["from"], "agent:desktop");
    assert_eq!(first.get("re"), None, "{first}");
    let expected = json!({
        "source": "pc", "app": "Chrome", "title": "A video", "artist": "Somebody",
        "position_ms": 1_000, "duration_ms": 60_000, "playing": false, "can_seek": true,
    });
    assert_eq!(first["payload"], expected);

    deck.now.lock().unwrap().as_mut().unwrap().title = "Another".to_string();
    assert_eq!(
        client.expect("media.state").await["payload"]["title"],
        "Another"
    );

    // A second link is told as well: each has its own view.
    let mut other = agent.trusted().await;
    assert_eq!(
        other.expect("media.state").await["payload"]["title"],
        "Another"
    );

    // The player closes: once more, stopped, and then nothing.
    *deck.now.lock().unwrap() = None;
    let last = client.expect("media.state").await;
    assert_eq!(last["payload"]["title"], "Another");
    assert_eq!(last["payload"]["playing"], false);
    assert!(client.is_served().await);
}

/// A cover goes ahead of the state that names it, once to each link.
#[tokio::test]
async fn a_cover_is_sent_in_pieces_before_the_state_that_names_it() {
    let deck = Deck::with("A video");
    let mut picture = vec![0xFF, 0xD8, 0xFF, 0xE0];
    picture.resize(media::ART_PIECE_BYTES + 10, 9);
    let cover = media::Art::of(picture).unwrap();
    deck.now.lock().unwrap().as_mut().unwrap().art = Some(cover.clone());
    let agent = Agent::playing(&deck).await;
    tokio::time::sleep(Duration::from_millis(50)).await;
    let mut client = agent.trusted().await;

    let first = client.expect("media.art").await;
    assert_eq!(first["payload"]["key"], cover.key.as_str());
    assert_eq!(first["payload"]["mime"], "image/jpeg");
    assert_eq!(
        (&first["payload"]["part"], &first["payload"]["parts"]),
        (&json!(0), &json!(2))
    );
    let second = client.expect("media.art").await;
    assert_eq!(second["payload"]["part"], 1);
    assert_eq!(second["payload"]["data"], media::base64(&[9; 10]));
    let state = client.expect("media.state").await;
    assert_eq!(state["payload"]["art_url"], format!("art:{}", cover.key));

    // The same cover with another title is not sent again.
    deck.now.lock().unwrap().as_mut().unwrap().title = "Another".to_string();
    let state = client.expect("media.state").await;
    assert_eq!(state["payload"]["title"], "Another");
    assert_eq!(state["payload"]["art_url"], format!("art:{}", cover.key));
}

/// What plays is for a device that proved the token.
#[tokio::test]
async fn a_link_that_is_not_trusted_is_not_told_what_plays() {
    let agent = Agent::playing(&Deck::with("A video")).await;
    tokio::time::sleep(Duration::from_millis(50)).await;
    let mut asked = agent.connect().await;
    asked.hello().await;
    asked.expect("auth.challenge").await;
    let heard = timeout(Duration::from_millis(150), asked.socket.next()).await;
    assert!(heard.is_err(), "heard {heard:?} before trust");
}

/// A command reaches the player, and its effect comes as the next state.
#[tokio::test]
async fn a_media_command_drives_the_player() {
    let deck = Deck::with("A video");
    let agent = Agent::playing(&deck).await;
    tokio::time::sleep(Duration::from_millis(50)).await;
    let mut client = agent.trusted().await;
    assert_eq!(
        client.expect("media.state").await["payload"]["playing"],
        false
    );

    let play = json!({"source": "pc", "command": "play_pause"});
    client.send("media.command", "m1", None, play).await;
    let state = client.expect("media.state").await;
    assert_eq!(
        state["payload"]["playing"], true,
        "no answer but the new state"
    );

    let seek = json!({"source": "pc", "command": "seek", "value": 30_000});
    client.send("media.command", "m2", None, seek).await;
    assert!(client.is_served().await);
    let got = deck.got.lock().unwrap().clone();
    let expected = vec![
        (MediaCommandKind::PlayPause, None),
        (MediaCommandKind::Seek, Some(30_000.0)),
    ];
    assert_eq!(got, expected);
}

/// The code and the `re` of the `error` that comes next. The link stays open.
async fn refusal(client: &mut Client) -> (String, String) {
    let error = client.expect("error").await;
    assert_eq!(error["payload"].get("re"), error.get("re"), "{error}");
    let text = |value: &Value| value.as_str().unwrap_or_default().to_string();
    (text(&error["payload"]["code"]), text(&error["re"]))
}

/// The volume is the PC's: it is told and set with nothing playing.
#[tokio::test]
async fn the_pcs_volume_is_told_and_set_with_nothing_playing() {
    let deck = Deck::default();
    *deck.level.lock().unwrap() = Some(40);
    let agent = Agent::playing(&deck).await;
    let mut client = agent.trusted().await;
    let audio = client.expect("audio.state").await;
    assert_eq!(audio["payload"]["volume"], 0.4);

    let volume = json!({"source": "pc", "command": "volume", "value": 0.45});
    client.send("media.command", "v1", None, volume).await;
    let audio = client.expect("audio.state").await;
    assert_eq!(audio["payload"]["volume"], 0.45);
    assert_eq!(*deck.level.lock().unwrap(), Some(45));
    assert!(client.is_served().await);
}

/// A command that cannot be done is answered with why, and the link stays.
#[tokio::test]
async fn a_media_command_that_cannot_be_done_is_answered_with_an_error() {
    let deck = Deck::with("A video");
    let agent = Agent::playing(&deck).await;
    tokio::time::sleep(Duration::from_millis(50)).await;
    let mut client = agent.trusted().await;
    client.expect("media.state").await;

    let volume = json!({"source": "pc", "command": "volume", "value": 0.5});
    client.send("media.command", "v1", None, volume).await;
    assert_eq!(
        refusal(&mut client).await,
        ("unsupported".to_string(), "v1".to_string())
    );

    *deck.now.lock().unwrap() = None;
    client.expect("media.state").await;
    let next = json!({"source": "pc", "command": "next"});
    client.send("media.command", "n1", None, next).await;
    assert_eq!(
        refusal(&mut client).await,
        ("no_player".to_string(), "n1".to_string())
    );
    assert!(client.is_served().await);

    // An agent that serves no media at all says the same.
    let bare = Agent::paired().await;
    let mut client = bare.trusted().await;
    let next = json!({"source": "pc", "command": "next"});
    client.send("media.command", "n2", None, next).await;
    assert_eq!(
        refusal(&mut client).await,
        ("no_player".to_string(), "n2".to_string())
    );
}

/// The token is proved, never sent, once a device is paired.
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

/// Without the token there is no proof.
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

/// `role` and `from` of the hello are checked.
#[tokio::test]
async fn the_first_frame_must_be_a_core_hello_from_the_device() {
    for agent in [Agent::paired().await, Agent::pairing().await] {
        let good = json!({"role": "core", "version": "0.1.0", "nonce": CORE_NONCE});
        let no_nonce = json!({"role": "core", "version": "0.1.0"});
        let other_role = json!({"role": "agent", "version": "0.1.0", "nonce": CORE_NONCE});
        let no_version = json!({"role": "core", "version": "", "nonce": CORE_NONCE});
        let action = json!({"action_id": "open-something"});
        for (from, kind, payload, code) in [
            ("device", "action.run", action, "hello_required"),
            ("device", "hello", no_nonce, "bad_hello"),
            ("device", "hello", other_role, "bad_hello"),
            ("device", "hello", no_version, "bad_hello"),
            ("ui", "hello", good.clone(), "bad_hello"),
            ("agent:desktop", "hello", good, "bad_hello"),
        ] {
            let mut client = agent.connect().await;
            client.send_as(from, kind, "r1", None, payload).await;
            client.expect_refusal(code, Some("r1")).await;
            assert!(!client.seen.contains("auth.challenge"));
            assert!(!client.seen.contains("pair.offer"));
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
    assert_eq!(error["payload"]["code"], "bad_payload");
    assert_eq!(error["re"], "m7");
    assert_eq!(error["payload"]["re"], "m7", "named in the payload as well");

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
        client.expect_refusal("bad_payload", Some("h9")).await;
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

// Pairing only while the person at the PC has opened it.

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

    agent.memory.open();
    let mut client = agent.connect().await;
    let token = client.pair().await;
    assert_eq!(agent.kept(), [token.as_str()]);
    assert!(!agent.memory.is_open(), "pairing is closed again");

    // Paired now: no more offers, whoever asks.
    agent.memory.open();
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

    // Another machine asks meanwhile.
    for _ in 0..3 {
        let mut second = agent.connect_from("127.0.0.2").await;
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

/// A device that lost power and came back is not kept waiting for
/// its own dead link.
#[tokio::test]
async fn the_same_address_asking_again_takes_its_own_offer_over() {
    let agent = Agent::pairing().await;
    let mut dead = agent.connect().await;
    let (dead_offer, dead_token) = dead.offered().await;

    let mut back = agent.connect().await;
    let (offer_id, token) = back.offered().await;
    assert_ne!(token, dead_token);
    // The old link is closed, and an answer on it would come too late anyway.
    let late = json!({"v": 0, "type": "pair.answer", "id": "p1", "ts": 1, "from": "device",
                      "re": dead_offer, "payload": {"accepted": true}});
    let _ = dead.socket.send(Message::text(late.to_string())).await;
    dead.expect_closed().await;
    // The log says why it was closed, and that was not for want of room.
    let log = agent.log();
    assert!(log.contains("its pairing offer was taken over"), "{log}");
    assert!(!log.contains("make room"), "{log}");

    back.answer(&offer_id, true).await;
    back.prove(&token, "p1").await;
    back.expect("hello").await;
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
    client.expect_refusal("bad_payload", Some("p1")).await;

    assert!(agent.kept().is_empty());
}

// A link lost in the middle of pairing.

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

/// The two minutes run from the offer, however late the press came.
#[tokio::test]
async fn an_accepted_token_ends_two_minutes_after_the_offer_not_the_answer() {
    assert_eq!(Waits::default().pairing, Duration::from_secs(120));
    let waits = Waits {
        pairing: Duration::from_millis(300),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open();
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;

    // A late press, two thirds of the way through.
    tokio::time::sleep(Duration::from_millis(200)).await;
    client.answer(&offer_id, true).await;
    client.expect("auth.challenge").await;
    drop(client);

    // 350 ms after the offer, 150 ms after the answer: the token is gone, and
    // the device is offered a new one instead of being asked to prove it.
    tokio::time::sleep(Duration::from_millis(150)).await;
    let mut client = agent.connect().await;
    client.hello().await;
    let offer = client.expect("pair.offer").await;
    assert_ne!(offer["payload"]["token"], token.as_str());
    assert!(agent.kept().is_empty());
    assert!(!agent.log().contains(&token));
}

// `unpair` takes back a pairing that is under way.

#[tokio::test]
async fn unpair_cancels_an_offer_that_is_out() {
    let agent = Agent::pairing().await;
    let mut client = agent.connect().await;
    let (offer_id, _) = client.offered().await;

    agent.memory.shut();
    client.answer(&offer_id, true).await;
    client.expect_refusal("not_paired", Some("p1")).await;
    assert!(agent.kept().is_empty());
    assert!(!client.seen.contains("auth.challenge"));
}

#[tokio::test]
async fn unpair_cancels_a_token_that_was_accepted_but_not_proved() {
    let agent = Agent::pairing().await;
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.answer(&offer_id, true).await;

    // After the challenge went out: the proof is right, and still too late.
    let challenge = client.expect("auth.challenge").await;
    agent.memory.shut();
    let agent_nonce = Nonce::new(challenge["payload"]["nonce"].as_str().unwrap()).unwrap();
    let ours = proof(
        &Token::new(&*token).unwrap(),
        Prover::Core,
        &Nonce::new(CORE_NONCE).unwrap(),
        &agent_nonce,
    );
    let id = challenge["id"].as_str().unwrap().to_string();
    let payload = json!({"proof": serde_json::to_value(&ours).unwrap()});
    client.send("auth.proof", "x1", Some(&id), payload).await;
    client.expect_refusal("not_paired", Some("x1")).await;
    assert!(agent.kept().is_empty());

    // Nor does the device get in with it on a new link.
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;

    // Opening pairing again is a new pairing: an old offer is not part of it.
    agent.memory.open();
    let mut client = agent.connect().await;
    let (offer_id, old) = client.offered().await;
    client.answer(&offer_id, true).await;
    client.expect("auth.challenge").await;
    drop(client);
    agent.memory.open();
    let mut client = agent.connect().await;
    client.hello().await;
    let frame = client.next().await.unwrap();
    assert_eq!(frame["payload"]["code"], "not_paired", "{frame}");
    assert!(agent.kept().is_empty());
    assert!(!agent.log().contains(&old));
}

/// What was read at the hello may be old when the offer is about to go
/// out. If another link has finished pairing since, or pairing was closed,
/// no token is offered.
#[tokio::test]
async fn no_offer_goes_out_when_things_changed_since_the_hello() {
    // Read 1 is the one at the hello, read 2 the look before the offer.
    let agent = Agent::pairing().await;
    agent.memory.paired_from_read.store(2, Ordering::SeqCst);
    let mut late = agent.connect().await;
    late.hello().await;
    late.expect_refusal("pairing_busy", Some("h1")).await;
    assert!(!late.seen.contains("pair.offer"), "{}", late.seen);
    assert!(!late.seen.contains("\"token\""));

    let agent = Agent::pairing().await;
    agent.memory.closed_from_read.store(2, Ordering::SeqCst);
    let mut late = agent.connect().await;
    late.hello().await;
    late.expect_refusal("not_paired", Some("h1")).await;
    assert!(!late.seen.contains("pair.offer"), "{}", late.seen);

    // And a store asked to keep a second token refuses, whoever asks.
    let agent = Agent::pairing().await;
    let mut device = agent.connect().await;
    let token = device.pair().await;
    let window = agent.memory.open();
    let other = Token::new(WRONG).unwrap();
    let kept = agent.memory.keep(&other, &window, &|| true);
    assert!(matches!(kept, Err(KeepError::AlreadyPaired)));
    assert_eq!(agent.memory.token.lock().unwrap().as_deref(), Some(&*token));
}

/// The device proves an accepted token on two links. The second is as
/// good as the first: the agent is paired with exactly that token.
#[tokio::test]
async fn the_same_accepted_token_proved_on_two_links_is_trusted_on_both() {
    let agent = Agent::pairing().await;
    let mut first = agent.connect().await;
    let (offer_id, token) = first.offered().await;
    first.answer(&offer_id, true).await;
    let first_challenge = first.expect("auth.challenge").await;

    // A second link is challenged with the accepted token before the first
    // one has proved it.
    let mut second = agent.connect().await;
    second.hello().await;
    let second_challenge = second.expect("auth.challenge").await;

    let prove = |challenge: &Value| {
        let agent_nonce = Nonce::new(challenge["payload"]["nonce"].as_str().unwrap()).unwrap();
        let core_nonce = Nonce::new(CORE_NONCE).unwrap();
        let ours = proof(
            &Token::new(&*token).unwrap(),
            Prover::Core,
            &core_nonce,
            &agent_nonce,
        );
        let id = challenge["id"].as_str().unwrap().to_string();
        (id, json!({"proof": serde_json::to_value(&ours).unwrap()}))
    };
    let (id, payload) = prove(&first_challenge);
    first.send("auth.proof", "x1", Some(&id), payload).await;
    first.expect("hello").await;
    let (id, payload) = prove(&second_challenge);
    second.send("auth.proof", "x1", Some(&id), payload).await;
    assert_is_agent_hello(&second.expect("hello").await);
    assert_eq!(agent.kept(), [token.as_str()], "stored once");
}

/// The two minutes are over for the proof as well as for the press.
#[tokio::test]
async fn a_proof_that_comes_after_the_offers_time_is_up_stores_nothing() {
    let waits = Waits {
        pairing: Duration::from_millis(300),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;
    tokio::time::sleep(Duration::from_millis(200)).await;
    device.answer(&offer_id, true).await;
    let challenge = device.expect("auth.challenge").await;

    // The press was in time. The proof, 150 ms later, is not.
    tokio::time::sleep(Duration::from_millis(150)).await;
    let agent_nonce = Nonce::new(challenge["payload"]["nonce"].as_str().unwrap()).unwrap();
    let core_nonce = Nonce::new(CORE_NONCE).unwrap();
    let ours = proof(
        &Token::new(&*token).unwrap(),
        Prover::Core,
        &core_nonce,
        &agent_nonce,
    );
    let id = challenge["id"].as_str().unwrap().to_string();
    let payload = json!({"proof": serde_json::to_value(&ours).unwrap()});
    device.send("auth.proof", "x1", Some(&id), payload).await;
    device.expect_refusal("not_paired", Some("x1")).await;
    assert!(agent.kept().is_empty());
    assert!(agent.memory.token.lock().unwrap().is_none());
}

/// `unpair` during a login. The proof is right, and the token it proves
/// is not the stored one any more.
#[tokio::test]
async fn a_token_removed_during_the_login_is_not_trusted() {
    let agent = Agent::paired().await;
    let mut device = agent.connect().await;
    device.hello().await;
    let challenge = device.expect("auth.challenge").await;
    *agent.memory.token.lock().unwrap() = None;
    device.answer_challenge(&challenge, TOKEN).await;
    device.expect_refusal("unauthorized", Some("x1")).await;
    assert!(!agent.log().contains("trusted:"));

    // The same when it was replaced by another.
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let mut device = agent.connect().await;
    device.hello().await;
    let challenge = device.expect("auth.challenge").await;
    *agent.memory.token.lock().unwrap() = Some(WRONG.to_string());
    device.answer_challenge(&challenge, TOKEN).await;
    device.expect_refusal("unauthorized", Some("x1")).await;
}

/// Reads of the store do not queue up behind links that have gone. While
/// one read is running, any number of links are served by one more.
#[tokio::test]
async fn links_that_come_and_go_do_not_queue_up_reads_of_the_store() {
    let patient = Waits {
        hello: TOO_LONG * 6,
        ..Waits::default()
    };
    let agent = Agent::start(None, patient).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    agent.memory.reads_wait.store(true, Ordering::SeqCst);

    // Far more links than there are places: most are closed again while the
    // disk is still busy with the first read.
    let mut links = Vec::new();
    for _ in 0..40 {
        let mut link = agent.connect_from("127.0.0.2").await;
        link.hello().await;
        links.push(link);
    }
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert_eq!(
        agent.memory.reads.load(Ordering::SeqCst),
        1,
        "one read runs"
    );

    agent.memory.reads_wait.store(false, Ordering::SeqCst);
    // The last links are the ones still open, and they get their challenge.
    links.last_mut().unwrap().expect("auth.challenge").await;
    let reads = agent.memory.reads.load(Ordering::SeqCst);
    assert!(reads <= 3, "{reads} reads for 40 links: they queued up");
    agent.trusted().await;
}

/// A listener that is given up takes its links with it.
#[tokio::test]
async fn a_listener_that_is_given_up_closes_the_links_it_started() {
    let memory = Arc::new(Memory::default());
    *memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let lines = Arc::new(Mutex::new(Vec::<String>::new()));
    let keep = Arc::clone(&lines);
    let settings = Settings {
        rig: "desktop".to_string(),
        version: "9.9.9".to_string(),
        store: Arc::clone(&memory) as Arc<dyn Store>,
        clock: Box::new(HandClock(Arc::new(AtomicU64::new(NOW_MS)), Arc::default())),
        log: Arc::new(move |line: &str| keep.lock().unwrap().push(line.to_string())),
        waits: Waits {
            hello: TOO_LONG * 6,
            recheck: Duration::from_millis(10),
            ..Waits::default()
        },
        serve_own_addresses: None,
        media: None,
    };
    let server = Server::bind("127.0.0.1:0".parse().unwrap(), settings)
        .await
        .unwrap();
    let address = server.local_addr().unwrap();
    let broken = Arc::new(AtomicBool::new(false));
    let accept = async |listener: &tokio::net::TcpListener| match broken.load(Ordering::SeqCst) {
        true => Err(io::Error::other("the address is gone")),
        false => listener.accept().await,
    };
    let agent = Agent {
        address,
        lines,
        memory: Arc::clone(&memory),
        no_zone: Arc::default(),
        now: Arc::default(),
        running: tokio::spawn(async {}),
    };

    let device = async {
        let mut trusted = agent.trusted().await;
        let mut untrusted = agent.connect().await;
        assert!(trusted.is_served().await);

        // From here every accept fails. One more link wakes the accept that
        // was already waiting; the ones after it are the failures.
        broken.store(true, Ordering::SeqCst);
        let _last = TcpStream::connect(address).await.unwrap();
        trusted.expect_closed().await;
        untrusted.expect_closed().await;
    };
    let (error, ()) = timeout(TOO_LONG, async {
        tokio::join!(server.run_with(accept), device)
    })
    .await
    .expect("run() never gave up, or left its links open");
    assert_eq!(error.to_string(), "the address is gone");
    let log = agent.log();
    assert!(log.contains("closed with its listener"), "{log}");
    assert!(!log.contains("make room"), "{log}");
}

/// A core that keeps sending still hears a ping every interval, so it
/// can tell a link that answers nothing from one that is dead.
#[tokio::test]
async fn a_ping_goes_out_every_interval_even_to_a_link_that_keeps_talking() {
    let every = Duration::from_millis(100);
    let waits = Waits {
        ping: every,
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let mut chatty = agent.trusted().await;

    // A frame every 10 ms that the agent has nothing to answer to.
    let until = tokio::time::Instant::now() + every * 5;
    let mut pings = 0;
    let mut number = 0;
    while tokio::time::Instant::now() < until {
        number += 1;
        let id = format!("r{number}");
        let payload = json!({"action_id": "open-something"});
        chatty.send("action.run", &id, None, payload).await;
        let wait = tokio::time::Instant::now() + Duration::from_millis(10);
        while let Ok(message) = tokio::time::timeout_at(wait, chatty.socket.next()).await {
            match message {
                Some(Ok(Message::Ping(_))) => pings += 1,
                other => panic!("expected only pings, got {other:?}"),
            }
        }
    }
    assert!(pings >= 3, "{pings} pings in five intervals of talking");
    assert!(chatty.is_served().await);
}

#[tokio::test]
async fn no_press_in_time_voids_the_offer() {
    let agent = Agent::start(None, quick()).await;
    agent.memory.open();
    let mut client = agent.connect().await;
    let (offer_id, token) = client.offered().await;
    client.expect_closed().await;
    let late = json!({"v": 0, "type": "pair.answer", "id": "p1", "ts": 1, "from": "device",
                      "re": offer_id, "payload": {"accepted": true}});
    let _ = client.socket.send(Message::text(late.to_string())).await;

    agent.memory.shut();
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;
    assert!(agent.kept().is_empty());
    assert!(!agent.log().contains(&token));

    // An offer that runs out takes its pairing file with it.
    let agent = Agent::start(None, quick()).await;
    agent.memory.open();
    let mut client = agent.connect().await;
    client.offered().await;
    client.expect_closed().await;
    closed_soon(&agent).await;
}

/// The pairing file goes, a moment after the agent decided to remove it.
async fn closed_soon(agent: &Agent) {
    for _ in 0..200 {
        if !agent.memory.is_open() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("the pairing file was left where the agent should have removed it");
}

// What went wrong on the PC stays on the PC.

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

    // Nothing is paired and that pairing is over: the token it could not
    // store is not held for a later link, which would find the pairing closed.
    agent.memory.keep_fails.store(false, Ordering::SeqCst);
    assert!(!agent.memory.is_open());
    let mut client = agent.connect().await;
    client.hello().await;
    client.expect_refusal("not_paired", Some("h1")).await;
    assert!(agent.kept().is_empty());
    // It was turned away as a link to an agent with nothing to pair, not as
    // one that came for a token the agent was still holding.
    let log = agent.log();
    assert!(log.contains("not paired, and pairing is not open"), "{log}");
    assert!(
        !log.contains("the pairing this token was offered in"),
        "{log}"
    );
    // The person runs `pair` again, and now the disk works.
    agent.memory.open();
    let mut client = agent.connect().await;
    let token = client.pair().await;
    assert_eq!(agent.kept(), [token.as_str()]);

    // A config that cannot be read is not the same as "not paired".
    agent.memory.read_fails.store(true, Ordering::SeqCst);
    let mut client = agent.connect().await;
    client.hello().await;
    let error = client.expect_refusal("unavailable", Some("h1")).await;
    assert!(!error.to_string().contains("fire"), "{error}");
    // The words fit whatever the agent could not do, not only its config.
    assert_eq!(
        error["payload"]["message"],
        "the agent cannot serve this link right now; its log says why"
    );
    assert!(agent.log().contains("the disk is on fire"));

    // Nor does a bad frame get its details back before the link is trusted.
    agent.memory.read_fails.store(false, Ordering::SeqCst);
    let mut client = agent.connect().await;
    client.send("hello", "h9", None, json!({"role": 7})).await;
    let error = client.expect_refusal("bad_payload", Some("h9")).await;
    assert_eq!(
        error["payload"]["message"],
        "the payload does not fit the frame's type"
    );
}

// The config file.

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

    // `unpair` while the offer is out takes it back, in the real files too.
    config::open_pairing(&path, NOW_MS - 1_000).unwrap();
    let mut client = agent.connect().await;
    let (offer_id, _) = client.offered().await;
    assert!(!config::remove_token(&path).unwrap().had_token);
    client.answer(&offer_id, true).await;
    client.expect_refusal("not_paired", Some("p1")).await;
    assert_eq!(fs::read_to_string(&path).unwrap(), before);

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
        2,
        "the config and its lock"
    );
}

#[tokio::test]
async fn taking_the_token_out_of_the_config_unpairs_without_a_restart() {
    let dir = TempDir::new("server-unpair");
    let path = dir.join("local.toml");
    fs::write(&path, format!("[agent]\ntoken = \"{TOKEN}\"\n")).unwrap();
    let agent = Agent::start(Some(path.clone()), Waits::default()).await;
    agent.trusted().await;

    assert!(config::remove_token(&path).unwrap().had_token);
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

// Links that prove nothing cannot keep the device out.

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

// Dead links do not hold a place.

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

/// Nobody else can bind the agent's address next to it, even when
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
        clock: Box::new(HandClock(Arc::new(AtomicU64::new(NOW_MS)), Arc::default())),
        log: Arc::new(|_: &str| {}),
        waits: Waits::default(),
        serve_own_addresses: None,
        media: None,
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

// Who gets the places for links that have proved nothing.

#[tokio::test]
async fn an_address_that_keeps_connecting_pushes_out_only_its_own_links() {
    // A wait so long that only being pushed out closes a silent link.
    let patient = Waits {
        hello: TOO_LONG * 6,
        ..Waits::default()
    };
    let agent = Agent::start(None, patient).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());

    // The device is half way through its login when the other address starts.
    let mut device = agent.connect().await;
    device.hello().await;
    let challenge = device.expect("auth.challenge").await;
    let mut flood = Vec::new();
    for _ in 0..MAX_UNTRUSTED * 4 {
        flood.push(agent.connect_from("127.0.0.2").await);
    }

    // It was not pushed out: its proof is still read and answered.
    let token = Token::new(TOKEN).unwrap();
    let agent_nonce = Nonce::new(challenge["payload"]["nonce"].as_str().unwrap()).unwrap();
    let core_nonce = Nonce::new(CORE_NONCE).unwrap();
    let ours = proof(&token, Prover::Core, &core_nonce, &agent_nonce);
    let id = challenge["id"].as_str().unwrap().to_string();
    let payload = json!({"proof": serde_json::to_value(&ours).unwrap()});
    device.send("auth.proof", "x1", Some(&id), payload).await;
    assert_is_agent_hello(&device.expect("hello").await);

    // More logins while the other address goes on connecting.
    for _ in 0..10 {
        flood.push(agent.connect_from("127.0.0.2").await);
        let mut login = agent.connect().await;
        flood.push(agent.connect_from("127.0.0.2").await);
        login.login(TOKEN).await.expect("a login was pushed out");
    }

    // The address that flooded lost its own oldest links instead.
    flood[0].expect_closed().await;
    flood[1].expect_closed().await;
}

#[tokio::test]
async fn a_link_from_this_pc_itself_is_refused_unless_the_agent_is_on_loopback() {
    assert!(is_own_address("127.0.0.1:5".parse().unwrap()));
    // Only "not an address of this machine" lets a link in. A check that
    // fails for any other reason is no proof that the peer is somebody else.
    assert!(is_own(Ok(())));
    assert!(!is_own(Err(io::ErrorKind::AddrNotAvailable.into())));
    for unclear in [
        io::ErrorKind::PermissionDenied,
        io::ErrorKind::AddrInUse,
        io::ErrorKind::Other,
    ] {
        assert!(is_own(Err(unclear.into())), "{unclear:?}");
    }
    assert!(is_own_address("[::1]:5".parse().unwrap()) || cfg!(not(windows)));
    // TEST-NET-1 is nobody's address.
    assert!(!is_own_address("192.0.2.1:5".parse().unwrap()));

    // The tests listen on loopback, where the rule is off by itself. Turned
    // on by hand, the test's own links are links from this PC.
    let agent = Agent::start_as(None, Waits::default(), Some(false)).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    assert!(agent.try_connect("/ws", None).await.is_err());
    assert!(agent.log().contains("a link from this PC itself"));
    assert!(!agent.log().contains("trusted"));
}

/// A client that connects and never sends the HTTP upgrade.
#[tokio::test]
async fn a_tcp_client_that_never_upgrades_is_closed_and_holds_nobody_up() {
    assert_eq!(Waits::default().handshake, Duration::from_secs(3));
    let waits = Waits {
        handshake: Duration::from_millis(80),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());

    let mut idle = Vec::new();
    for _ in 0..MAX_UNTRUSTED + 2 {
        idle.push(TcpStream::connect(agent.address).await.unwrap());
    }
    agent.trusted().await;
    // Every one of them is closed by the agent: reading ends, with nothing read.
    for mut stream in idle {
        let mut byte = [0u8; 1];
        let read = timeout(TOO_LONG, stream.read(&mut byte)).await;
        assert!(matches!(read, Ok(Ok(0)) | Ok(Err(_))), "{read:?}");
    }
}

/// A proof heard on one link is worth nothing on the next.
#[tokio::test]
async fn a_recorded_proof_replayed_on_a_new_link_is_refused() {
    let agent = Agent::paired().await;
    let mut device = agent.connect().await;
    device.login(TOKEN).await.unwrap();
    let recorded = device.proved.clone().unwrap();

    // Same hello, same core nonce, and the proof that worked a moment ago.
    let mut replay = agent.connect().await;
    replay.hello().await;
    let challenge = replay.expect("auth.challenge").await;
    let id = challenge["id"].as_str().unwrap().to_string();
    replay.send("auth.proof", "x1", Some(&id), recorded).await;
    replay.expect_refusal("unauthorized", Some("x1")).await;
}

// Unpairing closes a link that is open.

#[tokio::test]
async fn unpair_closes_a_trusted_link_and_pairing_can_start_over() {
    let waits = Waits {
        ping: Duration::from_millis(60),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let mut quiet = agent.trusted().await;
    let mut busy = agent.trusted().await;

    // What `unpair` does to the store.
    *agent.memory.token.lock().unwrap() = None;

    // One link never stops sending; the other only answers pings.
    let dropped = async {
        loop {
            if busy.socket.send(Message::text("[]")).await.is_err() {
                return;
            }
            match timeout(TOO_LONG, busy.socket.next()).await.unwrap() {
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => return,
                Some(Ok(_)) => tokio::time::sleep(Duration::from_millis(5)).await,
            }
        }
    };
    timeout(Duration::from_secs(3), dropped)
        .await
        .expect("a link that keeps talking was not dropped");
    quiet.expect_closed().await;
    assert!(agent.log().contains("no longer the stored one"));

    // `pair` right afterwards works: nothing is left to wait out.
    agent.memory.open();
    let mut device = agent.connect().await;
    let token = device.pair().await;
    assert_ne!(token, TOKEN);
    assert!(device.is_served().await);
}

/// A flood of refused links does not fill the log.
#[tokio::test]
async fn refusals_are_logged_only_so_many_times_a_minute() {
    let agent = Agent::unpaired().await;
    for _ in 0..40 {
        let mut client = agent.connect().await;
        client.hello().await;
        client.expect_refusal("not_paired", Some("h1")).await;
    }
    let refusals = agent.log().matches("refused").count();
    assert_eq!(refusals, REFUSALS_LOGGED_PER_MINUTE as usize);

    // What matters is still written.
    agent.memory.open();
    let mut device = agent.connect().await;
    device.pair().await;
    assert!(agent.log().contains("paired:"));
    assert!(agent.log().contains("trusted:"));
}

/// A trusted peer that stops reading does not hold its place.
#[tokio::test]
async fn a_trusted_peer_that_stops_reading_is_closed() {
    let waits = Waits {
        send: Duration::from_millis(100),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let mut deaf = agent.trusted().await;

    // Every bad frame gets an answer, and none of them is read.
    let said_so = || agent.log().contains("could not send a frame in time");
    for _ in 0..2_000_000 {
        let sent = timeout(
            Duration::from_secs(2),
            deaf.socket.feed(Message::text("[]")),
        )
        .await;
        if !matches!(sent, Ok(Ok(()))) || said_so() {
            break;
        }
    }
    for _ in 0..100 {
        if said_so() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    assert!(
        said_so(),
        "the agent kept waiting for a peer that reads nothing"
    );
}

/// A listener that fails again and again is given up, to be bound anew.
#[test]
fn accept_errors_in_a_row_end_the_listener_and_a_success_starts_the_count_over() {
    let mut errors = AcceptErrors::default();
    for _ in 1..MAX_ACCEPT_ERRORS {
        assert!(!errors.note(true));
    }
    assert!(!errors.note(false), "a link that came in is not an error");
    for _ in 1..MAX_ACCEPT_ERRORS {
        assert!(!errors.note(true));
    }
    assert!(errors.note(true), "this many in a row: stop and bind again");
}

#[test]
fn near_addresses_are_loopback_link_local_and_private() {
    for near in [
        "127.0.0.1",
        "169.254.7.1",
        "10.0.0.2",
        "172.16.0.9",
        "192.168.7.1",
        "::1",
        "fe80::1",
        "fd00::1",
    ] {
        assert!(is_near(near.parse().unwrap()), "{near}");
    }
    for far in ["192.0.2.10", "8.8.8.8", "172.32.0.1", "2001:db8::1"] {
        assert!(!is_near(far.parse().unwrap()), "{far}");
    }
}

// The follow-ups of the last review.

fn impatient(recheck: Duration) -> Waits {
    Waits {
        recheck,
        hello: TOO_LONG * 6,
        ..Waits::default()
    }
}

/// `unpair` ends an offer that is out, even when its peer says nothing.
#[tokio::test]
async fn unpair_closes_a_link_that_is_waiting_for_a_press() {
    assert_eq!(Waits::default().recheck, Duration::from_secs(1));
    let agent = Agent::start(None, impatient(Duration::from_millis(40))).await;
    agent.memory.open();
    let mut silent = agent.connect_from("127.0.0.2").await;
    silent.offered().await;

    agent.memory.shut();
    silent.expect_refusal("not_paired", Some("h1")).await;

    // `pair` again, and again: the device is offered a token each time.
    for _ in 0..3 {
        agent.memory.open();
        let mut device = agent.connect().await;
        device.offered().await;
        agent.memory.shut();
        device.expect_refusal("not_paired", Some("h1")).await;
    }
    agent.memory.open();
    let mut device = agent.connect().await;
    device.pair().await;
}

/// An offer made in a pairing that was closed does not make a new one busy.
#[tokio::test]
async fn an_offer_from_an_earlier_pairing_gives_way_to_the_new_one() {
    // The agent never looks by itself in this test: only the takeover acts.
    let agent = Agent::start(None, impatient(TOO_LONG * 6)).await;
    agent.memory.open();
    let mut silent = agent.connect_from("127.0.0.2").await;
    silent.offered().await;

    // Still the same pairing: another address is told to wait.
    let mut early = agent.connect().await;
    early.hello().await;
    early.expect_refusal("pairing_busy", Some("h1")).await;

    // `unpair` then `pair`, or just `pair` again.
    agent.memory.open();
    let mut device = agent.connect().await;
    let token = device.pair().await;
    silent.expect_closed().await;
    assert_eq!(agent.kept(), [token.as_str()]);
}

/// "no" to an old offer does not close a pairing opened after it.
#[tokio::test]
async fn declining_an_old_offer_leaves_a_newer_pairing_open() {
    let agent = Agent::start(None, impatient(TOO_LONG * 6)).await;
    agent.memory.open();
    let mut old = agent.connect_from("127.0.0.2").await;
    let (offer_id, _) = old.offered().await;

    let newer = agent.memory.open();
    old.answer(&offer_id, false).await;
    old.expect_refusal("pairing_declined", Some("p1")).await;
    assert!(
        agent.memory.window_exists(&newer),
        "the new pairing was closed"
    );
    let mut device = agent.connect().await;
    device.pair().await;
}

/// The places for untrusted links are not the offer's. Links that say
/// nothing, from the offer's own address, do not push the offer out.
#[tokio::test]
async fn a_link_waiting_for_a_press_is_not_closed_to_make_room() {
    let agent = Agent::start(None, impatient(TOO_LONG * 6)).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;

    let mut silent = Vec::new();
    for _ in 0..MAX_UNTRUSTED * 3 {
        silent.push(agent.connect().await);
    }
    silent[0].expect_closed().await;

    device.answer(&offer_id, true).await;
    device.prove(&token, "p1").await;
    device.expect("hello").await;
    assert_eq!(agent.kept(), [token.as_str()]);
}

/// Who may have the offer, and what a "yes" on an offer that was taken
/// over is worth. Asked of the state itself, because over sockets the order
/// of a late answer and a takeover cannot be set.
#[tokio::test]
async fn the_offer_goes_to_one_link_and_a_yes_on_a_lost_offer_holds_nothing() {
    let agent = Agent::unpaired().await;
    let settings = Settings {
        rig: "desktop".to_string(),
        version: "9.9.9".to_string(),
        store: Arc::clone(&agent.memory) as Arc<dyn Store>,
        clock: Box::new(HandClock(Arc::new(AtomicU64::new(NOW_MS)), Arc::default())),
        log: Arc::new(|_: &str| {}),
        waits: Waits::default(),
        serve_own_addresses: None,
        media: None,
    };
    let server = Server::bind("127.0.0.1:0".parse().unwrap(), settings)
        .await
        .unwrap();
    let shared = &server.shared;
    let (here, there): (IpAddr, IpAddr) =
        ("127.0.0.1".parse().unwrap(), "127.0.0.2".parse().unwrap());
    let bell = || Arc::new(super::Bell::default());
    let held = |window: &str| Accepted {
        token: Token::new(TOKEN).unwrap(),
        until: tokio::time::Instant::now() + Duration::from_secs(60),
        window: window.to_string(),
    };

    let first = bell();
    assert!(shared.offer(1, here, "w1", &first));
    assert!(
        !shared.offer(2, there, "w1", &bell()),
        "another address waits"
    );
    // The same address again takes the offer over, and the old link is rung out.
    assert!(shared.offer(3, here, "w1", &bell()));
    timeout(TOO_LONG, first.rung())
        .await
        .expect("the old link was not closed");

    // A no that arrives on the old link after that ends nothing: the offer
    // it answers is gone, and the new link's pairing is not its to close.
    assert!(!shared.decline(1, "w1"));
    assert!(!shared.has_ended("w1"));
    // A yes that arrives on the old link after that holds nothing.
    assert!(!shared.accept(1, held("w1")));
    assert!(shared.accepted().is_none());
    assert!(
        !shared.offer(2, there, "w1", &bell()),
        "link 3 still has the offer"
    );

    // More than one ended pairing is remembered: an older one that fails
    // late does not push out the one that was just declined.
    shared.end("w0");
    assert!(shared.has_ended("w0") && !shared.has_ended("w1"));
    // A yes on the link that has the offer is held, and then nobody is offered.
    assert!(shared.accept(3, held("w1")));
    assert!(shared.accepted().is_some());
    assert!(!shared.offer(4, here, "w1", &bell()));
    assert!(!shared.offer(4, there, "w1", &bell()));
    // Unless pairing was opened anew: what was accepted in the old one is dropped.
    assert!(shared.offer(5, there, "w2", &bell()));
    assert!(shared.accepted().is_none());
    // And an offer from the old pairing gives way to any address in the new one.
    assert!(shared.offer(6, here, "w3", &bell()));
    // A no on the link that has the offer ends that pairing, and only that one.
    assert!(shared.decline(6, "w3"));
    assert!(shared.has_ended("w3") && !shared.has_ended("w2"));
    shared.end("w-older");
    assert!(
        shared.has_ended("w3"),
        "a later failure pushed out the decline"
    );
    assert!(shared.has_ended("w0") && shared.has_ended("w-older"));
    // Only so many, and the oldest goes first.
    for more in ["w5", "w6"] {
        shared.end(more);
    }
    assert_eq!(super::ENDED_REMEMBERED, 4);
    assert!(!shared.has_ended("w0") && shared.has_ended("w3") && shared.has_ended("w6"));
}

/// The token is read again every 15 seconds on the clock, and a frame
/// that arrives in between does not put that off.
#[tokio::test]
async fn frames_do_not_put_off_the_look_at_the_token() {
    let every = Duration::from_millis(400);
    let waits = Waits {
        ping: every,
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let started = tokio::time::Instant::now();
    let mut link = agent.trusted().await;
    *agent.memory.token.lock().unwrap() = None;

    // A frame shortly before the look is due.
    tokio::time::sleep_until(started + every * 9 / 10).await;
    assert!(link.is_served().await);
    let closed = timeout(every * 6 / 10, link.expect_closed()).await;
    assert!(
        closed.is_ok(),
        "the link outlived the look by more than half"
    );
    assert!(agent.log().contains("no longer the stored one"));
}

/// One read of the config that fails does not cost a trusted link.
#[tokio::test]
async fn one_failed_read_of_the_token_is_tried_again_before_the_link_is_closed() {
    let waits = Waits {
        ping: Duration::from_millis(80),
        recheck: Duration::from_millis(20),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let mut link = agent.trusted().await;

    agent.memory.reads_to_fail.store(1, Ordering::SeqCst);
    let until = tokio::time::Instant::now() + Duration::from_millis(300);
    while let Ok(message) = tokio::time::timeout_at(until, link.socket.next()).await {
        assert!(matches!(message, Some(Ok(Message::Ping(_)))), "{message:?}");
        link.socket.flush().await.unwrap();
    }
    assert!(agent
        .log()
        .contains("could not read the config, trying once more"));
    assert!(link.is_served().await, "one failed read closed the link");

    // A config that stays unreadable does close it, and the log says that.
    agent.memory.read_fails.store(true, Ordering::SeqCst);
    link.expect_closed().await;
    let log = agent.log();
    assert!(log.contains("closed: could not read the config"), "{log}");
    assert!(!log.contains("no longer the stored one"), "{log}");
}

/// A trusted peer cannot fill the log with types the agent does not know.
#[tokio::test]
async fn unknown_types_are_logged_only_so_many_times_a_minute() {
    let agent = Agent::paired().await;
    let mut link = agent.trusted().await;
    for number in 0..40 {
        let id = format!("n{number}");
        link.send("notify", &id, None, json!({"app": "x"})).await;
    }
    assert!(link.is_served().await);
    let logged = agent.log().matches("unknown type").count();
    assert!(
        (1..=REFUSALS_LOGGED_PER_MINUTE as usize).contains(&logged),
        "{logged}"
    );
}

/// An `id` is the sender's to choose. A long one is not sent back twice in
/// every answer: past 64 characters `re` is left out, before trust and after.
#[tokio::test]
async fn a_long_id_is_not_echoed_back() {
    let agent = Agent::paired().await;
    let long = "x".repeat(60_000);
    let fits = "y".repeat(super::MAX_ID_ECHO);

    let mut early = agent.connect().await;
    let payload = json!({"action_id": "open-something"});
    early.send("action.run", &long, None, payload).await;
    let error = early.expect("error").await;
    assert_eq!(error["payload"]["code"], "hello_required");
    assert_eq!(error.get("re"), None);
    assert_eq!(error["payload"].get("re"), None);
    assert!(
        error.to_string().len() < 600,
        "{} bytes",
        error.to_string().len()
    );

    let mut link = agent.trusted().await;
    link.send("media.command", &long, None, json!({})).await;
    let error = link.expect("error").await;
    assert_eq!(error["payload"]["code"], "bad_payload");
    assert_eq!(error.get("re"), None);
    assert_eq!(error["payload"].get("re"), None);
    assert!(error.to_string().len() < 600);

    // An id of exactly the limit still comes back, in both places.
    link.send("media.command", &fits, None, json!({})).await;
    let error = link.expect("error").await;
    assert_eq!(error["re"], fits.as_str());
    assert_eq!(error["payload"]["re"], fits.as_str());
}

/// A read that fails says nothing about the token. After the proof it is
/// tried once more, and then answered as what it is.
#[tokio::test]
async fn a_read_that_fails_after_the_proof_is_unavailable_and_not_unauthorized() {
    let waits = Waits {
        recheck: Duration::from_millis(10),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());

    // One failed read: tried again, and the login goes through.
    let mut device = agent.connect().await;
    device.hello().await;
    let challenge = device.expect("auth.challenge").await;
    agent.memory.reads_to_fail.store(1, Ordering::SeqCst);
    device.answer_challenge(&challenge, TOKEN).await;
    assert_is_agent_hello(&device.expect("hello").await);

    // Two in a row: the agent cannot tell, and says that.
    let mut device = agent.connect().await;
    device.hello().await;
    let challenge = device.expect("auth.challenge").await;
    agent.memory.reads_to_fail.store(2, Ordering::SeqCst);
    device.answer_challenge(&challenge, TOKEN).await;
    device.expect_refusal("unavailable", Some("x1")).await;
    let log = agent.log();
    assert!(
        log.contains("could not read the token: the disk is on fire"),
        "{log}"
    );
    assert!(!log.contains("no longer the stored one"), "{log}");
}

/// A pairing file that cannot be read for a moment is not a closed pairing:
/// the offer that is out stays out.
#[tokio::test]
async fn one_failed_read_of_the_pairing_file_does_not_end_an_offer() {
    let agent = Agent::start(None, impatient(Duration::from_millis(30))).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;

    agent.memory.openings_to_fail.store(1, Ordering::SeqCst);
    tokio::time::sleep(Duration::from_millis(150)).await;
    assert!(agent.log().contains("trying once more"));
    device.answer(&offer_id, true).await;
    device.prove(&token, "p1").await;
    device.expect("hello").await;
    assert_eq!(agent.kept(), [token.as_str()]);

    // A file that stays unreadable ends it, as what it is.
    let agent = Agent::start(None, impatient(Duration::from_millis(30))).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    device.offered().await;
    agent.memory.openings_to_fail.store(1_000, Ordering::SeqCst);
    device.expect_refusal("unavailable", Some("h1")).await;
    assert!(agent.memory.is_open(), "it was not closed, only unreadable");
}

/// A second link of the device's read "no token" at its hello. By the time
/// the agent looks at the pairing for it, the first link has stored that
/// very token and closed the pairing: the second proves a stored token.
#[tokio::test]
async fn a_second_link_is_not_turned_away_because_the_first_just_stored_the_token() {
    let agent = Agent::pairing().await;
    let mut first = agent.connect().await;
    let (offer_id, token) = first.offered().await;
    first.answer(&offer_id, true).await;
    first.expect("auth.challenge").await;

    // What the first link's proof would do, set to happen between the second
    // link's two reads: the one at its hello and the look at the pairing.
    let next = agent.memory.reads.load(Ordering::SeqCst) + 2;
    *agent.memory.stored_from_read.lock().unwrap() = Some((next, token.clone()));
    let mut second = agent.connect().await;
    assert_is_agent_hello(&second.login(&token).await.expect("turned away"));
}

/// A "no" on the device ends that pairing even when its file stays.
#[tokio::test]
async fn no_more_offers_in_a_pairing_that_was_declined() {
    let agent = Agent::pairing().await;
    agent.memory.close_fails.store(true, Ordering::SeqCst);
    let mut device = agent.connect().await;
    let (offer_id, _) = device.offered().await;
    device.answer(&offer_id, false).await;
    device.expect_refusal("pairing_declined", Some("p1")).await;
    assert!(agent.memory.is_open(), "the file could not be removed");

    let mut again = agent.connect().await;
    again.hello().await;
    again.expect_refusal("not_paired", Some("h1")).await;
    assert!(!again.seen.contains("pair.offer"));

    // `pair` again is a new pairing, and that one is offered in.
    agent.memory.open();
    let mut device = agent.connect().await;
    device.offered().await;
}

/// Anybody can ask for an offer while pairing is open. The lines that
/// writes share the limit of the refusals, and "paired" is still written.
#[tokio::test]
async fn offers_are_logged_only_so_many_times_a_minute() {
    let agent = Agent::pairing().await;
    for _ in 0..40 {
        let mut asking = agent.connect().await;
        asking.offered().await;
    }
    let lines = agent.lines.lock().unwrap().len();
    assert!(
        lines <= REFUSALS_LOGGED_PER_MINUTE as usize,
        "{lines} lines for 40 offers"
    );
    let mut device = agent.connect().await;
    device.pair().await;
    assert!(agent.log().contains("paired:"));
}

/// A disk that does not answer does not hold a login for ever.
#[tokio::test]
async fn a_store_that_does_not_answer_is_unavailable_and_not_a_wait_for_ever() {
    // The device waits 5 seconds for an answer, so the agent gives the store
    // less than that in all, a second try included.
    assert_eq!(Waits::default().store, Duration::from_secs(4));
    let waits = Waits {
        // Long, so that only the store's own deadline can end the wait.
        hello: TOO_LONG * 6,
        store: Duration::from_millis(100),
        recheck: Duration::from_millis(10),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    agent.memory.reads_wait.store(true, Ordering::SeqCst);
    let mut device = agent.connect().await;
    device.hello().await;
    let started = tokio::time::Instant::now();
    device.expect_refusal("unavailable", Some("h1")).await;
    assert!(
        started.elapsed() < Duration::from_secs(2),
        "{:?}",
        started.elapsed()
    );
    assert!(agent.log().contains("the disk did not answer in time"));
    agent.memory.reads_wait.store(false, Ordering::SeqCst);
}

/// Nor does it keep a trusted link open that nobody can check any more.
#[tokio::test]
async fn a_trusted_link_is_closed_when_the_store_stops_answering() {
    let waits = Waits {
        ping: Duration::from_millis(80),
        recheck: Duration::from_millis(10),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let mut link = agent.trusted().await;
    agent.memory.reads_wait.store(true, Ordering::SeqCst);

    let closed = async {
        loop {
            match link.socket.next().await {
                Some(Ok(Message::Ping(_))) => link.socket.flush().await.unwrap(),
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => return,
                Some(Ok(other)) => panic!("unexpected {other:?}"),
            }
        }
    };
    timeout(Duration::from_secs(3), closed)
        .await
        .expect("the link stayed open with nothing to check it against");
    let log = agent.log();
    assert!(log.contains("closed: could not read the config"), "{log}");
    agent.memory.reads_wait.store(false, Ordering::SeqCst);
}

/// A link whose device has said yes and has not proved the token yet goes
/// with a listener that is given up, like every other link.
#[tokio::test]
async fn a_listener_that_is_given_up_closes_a_link_that_accepted_and_has_not_proved() {
    let memory = Arc::new(Memory::default());
    memory.open();
    let lines = Arc::new(Mutex::new(Vec::<String>::new()));
    let keep = Arc::clone(&lines);
    let settings = Settings {
        rig: "desktop".to_string(),
        version: "9.9.9".to_string(),
        store: Arc::clone(&memory) as Arc<dyn Store>,
        clock: Box::new(HandClock(Arc::new(AtomicU64::new(NOW_MS)), Arc::default())),
        log: Arc::new(move |line: &str| keep.lock().unwrap().push(line.to_string())),
        waits: Waits {
            hello: TOO_LONG * 6,
            recheck: Duration::from_millis(10),
            ..Waits::default()
        },
        serve_own_addresses: None,
        media: None,
    };
    let server = Server::bind("127.0.0.1:0".parse().unwrap(), settings)
        .await
        .unwrap();
    let address = server.local_addr().unwrap();
    let broken = Arc::new(AtomicBool::new(false));
    let accept = async |listener: &tokio::net::TcpListener| match broken.load(Ordering::SeqCst) {
        true => Err(io::Error::other("the address is gone")),
        false => listener.accept().await,
    };
    let agent = Agent {
        address,
        lines,
        memory: Arc::clone(&memory),
        no_zone: Arc::default(),
        now: Arc::default(),
        running: tokio::spawn(async {}),
    };

    let device = async {
        let mut device = agent.connect().await;
        let (offer_id, token) = device.offered().await;
        device.answer(&offer_id, true).await;
        let challenge = device.expect("auth.challenge").await;

        broken.store(true, Ordering::SeqCst);
        let _last = TcpStream::connect(address).await.unwrap();
        device.expect_closed().await;
        // The proof, sent into the closed link, stores nothing.
        let agent_nonce = Nonce::new(challenge["payload"]["nonce"].as_str().unwrap()).unwrap();
        let core_nonce = Nonce::new(CORE_NONCE).unwrap();
        let held = Token::new(&*token).unwrap();
        let ours = proof(&held, Prover::Core, &core_nonce, &agent_nonce);
        let frame = json!({"v": 0, "type": "auth.proof", "id": "x1", "ts": 1, "from": "device",
                           "re": challenge["id"], "payload": {"proof": ours}});
        let _ = device.socket.send(Message::text(frame.to_string())).await;
        tokio::time::sleep(Duration::from_millis(50)).await;
        assert!(memory.token.lock().unwrap().is_none());
        token
    };
    let (error, token) = timeout(TOO_LONG, async {
        tokio::join!(server.run_with(accept), device)
    })
    .await
    .expect("run() never gave up, or left the link open");
    assert_eq!(error.to_string(), "the address is gone");
    assert!(agent.kept().is_empty());
    assert!(!agent.log().contains(&token));
}

/// `pairing_failed` ends the pairing it happened in, whatever went wrong and
/// whether or not the pairing file is still there: no more offers in it.
#[tokio::test]
async fn after_pairing_failed_no_more_offers_are_made_in_that_pairing() {
    let agent = Agent::pairing().await;
    agent.memory.keep_fails_early.store(true, Ordering::SeqCst);
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;
    device.answer(&offer_id, true).await;
    device.prove(&token, "p1").await;
    device.expect_refusal("pairing_failed", Some("x1")).await;
    assert!(agent.log().contains("the config is locked"));
    // The agent removes the file of a pairing that failed.
    closed_soon(&agent).await;
    // Put back, as if that removal had failed too: what counts from here on
    // is what the agent remembers, not the file.
    *agent.memory.window.lock().unwrap() = Some("w0".to_string());

    // The config works again, and still nothing is offered in that pairing.
    agent.memory.keep_fails_early.store(false, Ordering::SeqCst);
    for _ in 0..2 {
        let mut again = agent.connect().await;
        again.hello().await;
        again.expect_refusal("not_paired", Some("h1")).await;
        assert!(!again.seen.contains("pair.offer"));
    }
    assert!(agent.kept().is_empty());

    // The person runs `pair` again.
    agent.memory.open();
    let mut device = agent.connect().await;
    let token = device.pair().await;
    assert_eq!(agent.kept(), [token.as_str()]);
}

/// The device proves an accepted token on two links, and the second proof
/// comes after the offer's time is up. The first link has stored the token,
/// so the second is not turned away: the device would drop a token the agent
/// holds.
#[tokio::test]
async fn a_late_second_proof_of_a_token_that_is_stored_by_now_is_trusted() {
    let waits = Waits {
        pairing: Duration::from_millis(300),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open();
    let mut first = agent.connect().await;
    let (offer_id, token) = first.offered().await;
    first.answer(&offer_id, true).await;
    let first_challenge = first.expect("auth.challenge").await;
    let mut second = agent.connect().await;
    second.hello().await;
    let second_challenge = second.expect("auth.challenge").await;

    first.answer_challenge(&first_challenge, &token).await;
    first.expect("hello").await;
    tokio::time::sleep(Duration::from_millis(350)).await;
    second.answer_challenge(&second_challenge, &token).await;
    assert_is_agent_hello(&second.expect("hello").await);
    assert_eq!(agent.kept(), [token.as_str()]);
}

/// Any peer can say hello while the config cannot be read. The line about
/// the second try is under the log's limit like the refusals are.
#[tokio::test]
async fn the_second_try_of_a_read_is_logged_only_so_many_times_a_minute() {
    let waits = Waits {
        recheck: Duration::from_millis(1),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.read_fails.store(true, Ordering::SeqCst);
    for _ in 0..30 {
        let mut link = agent.connect().await;
        link.hello().await;
        link.expect_refusal("unavailable", Some("h1")).await;
    }
    let lines = agent.lines.lock().unwrap().len();
    assert!(
        lines <= REFUSALS_LOGGED_PER_MINUTE as usize,
        "{lines} lines"
    );
}

/// A write that the disk does not finish does not hold the link, and when
/// it gets its turn after all it stores nothing: the device has been told
/// that pairing failed.
#[tokio::test]
async fn a_write_that_does_not_come_back_is_pairing_failed_and_stores_nothing_later() {
    let waits = Waits {
        hello: TOO_LONG * 6,
        store: Duration::from_millis(100),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;
    device.answer(&offer_id, true).await;
    agent.memory.keep_waits.store(true, Ordering::SeqCst);
    device.prove(&token, "p1").await;
    device.expect_refusal("pairing_failed", Some("x1")).await;
    assert!(agent.log().contains("the disk did not answer in time"));

    // The disk wakes up. The write that was waiting is too late to count.
    agent.memory.keep_waits.store(false, Ordering::SeqCst);
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(agent.kept().is_empty());
    assert!(agent.memory.token.lock().unwrap().is_none());
    // And that pairing is over.
    let mut again = agent.connect().await;
    again.hello().await;
    again.expect_refusal("not_paired", Some("h1")).await;
}

/// A pairing that has failed is over for every link, also for a second one
/// that holds the token the device accepted in it.
#[tokio::test]
async fn a_pairing_that_failed_on_one_link_is_not_stored_by_another() {
    let agent = Agent::pairing().await;
    let mut first = agent.connect().await;
    let (offer_id, token) = first.offered().await;
    first.answer(&offer_id, true).await;
    let first_challenge = first.expect("auth.challenge").await;
    let mut second = agent.connect().await;
    second.hello().await;
    let second_challenge = second.expect("auth.challenge").await;

    agent.memory.keep_fails_early.store(true, Ordering::SeqCst);
    first.answer_challenge(&first_challenge, &token).await;
    first.expect_refusal("pairing_failed", Some("x1")).await;

    // The config works again, and the second link's proof is right.
    agent.memory.keep_fails_early.store(false, Ordering::SeqCst);
    second.answer_challenge(&second_challenge, &token).await;
    second.expect_refusal("not_paired", Some("x1")).await;
    assert!(agent.kept().is_empty());
    assert!(agent.memory.token.lock().unwrap().is_none());
}

/// The two minutes can run out between the hello and the offer. The look
/// before the offer judges the pairing's age again, by the same clock.
#[tokio::test]
async fn no_offer_goes_out_once_the_pairing_is_too_old() {
    // Read 1 is the one at the hello, read 2 the look before the offer.
    let agent = Agent::pairing().await;
    agent.memory.old_from_read.store(2, Ordering::SeqCst);
    let mut late = agent.connect().await;
    late.hello().await;
    late.expect_refusal("not_paired", Some("h1")).await;
    assert!(!late.seen.contains("pair.offer"), "{}", late.seen);
    // It is the agent that removes a pairing file it finds too old.
    closed_soon(&agent).await;
}

/// Not knowing whether the token is stored is not "not paired", also after
/// the offer's two minutes.
#[tokio::test]
async fn a_failed_read_at_a_late_proof_is_unavailable_and_not_not_paired() {
    let waits = Waits {
        pairing: Duration::from_millis(300),
        recheck: Duration::from_millis(10),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;
    tokio::time::sleep(Duration::from_millis(200)).await;
    device.answer(&offer_id, true).await;
    let challenge = device.expect("auth.challenge").await;
    tokio::time::sleep(Duration::from_millis(150)).await;

    agent.memory.read_fails.store(true, Ordering::SeqCst);
    device.answer_challenge(&challenge, &token).await;
    device.expect_refusal("unavailable", Some("x1")).await;
    assert!(agent.kept().is_empty());
}

/// The store gets one stretch of time for everything it is asked between
/// the hello and the answer to it, not that long for each look: the device
/// waits 5 seconds, and two slow looks must not add up to more.
#[tokio::test]
async fn the_looks_of_one_step_share_one_deadline() {
    let agent = Agent::start(
        None,
        Waits {
            hello: TOO_LONG * 6,
            store: Duration::from_millis(300),
            ..Waits::default()
        },
    )
    .await;
    agent.memory.open();
    // A device has accepted and not proved: a second link is looked at twice
    // before its challenge, at the hello and for the pairing.
    let mut first = agent.connect().await;
    let (offer_id, _) = first.offered().await;
    first.answer(&offer_id, true).await;
    first.expect("auth.challenge").await;

    // Each look alone fits in the time, the two together do not.
    agent.memory.read_takes_ms.store(200, Ordering::SeqCst);
    let mut second = agent.connect().await;
    let started = tokio::time::Instant::now();
    second.hello().await;
    second.expect_refusal("unavailable", Some("h1")).await;
    let took = started.elapsed();
    assert!(took < Duration::from_millis(390), "answered after {took:?}");
    assert!(agent.log().contains("the disk did not answer in time"));
    agent.memory.read_takes_ms.store(0, Ordering::SeqCst);
}

/// A pairing file the agent finds older than its two minutes is removed, so
/// that it cannot look fresh again later.
#[tokio::test]
async fn a_pairing_file_found_too_old_at_a_hello_is_removed() {
    let agent = Agent::pairing().await;
    agent.memory.old_from_read.store(1, Ordering::SeqCst);
    let mut device = agent.connect().await;
    device.hello().await;
    device.expect_refusal("not_paired", Some("h1")).await;
    closed_soon(&agent).await;

    // In the real files too, and only the file of that pairing.
    let dir = TempDir::new("server-expired");
    let path = dir.join("local.toml");
    let agent = Agent::start(Some(path.clone()), Waits::default()).await;
    config::open_pairing(&path, NOW_MS - config::PAIRING_OPEN_MS - 1).unwrap();
    let mut device = agent.connect().await;
    device.hello().await;
    device.expect_refusal("not_paired", Some("h1")).await;
    for _ in 0..200 {
        if !config::pairing_file(&path).exists() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert!(
        !config::pairing_file(&path).exists(),
        "the old pairing file stayed"
    );
}

/// An answer that comes while the agent is looking at a slow disk is read
/// when it comes, not when the look is done.
#[tokio::test]
async fn an_answer_is_read_while_a_look_at_the_store_is_under_way() {
    let agent = Agent::start(None, impatient(Duration::from_millis(30))).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, _) = device.offered().await;

    // From here every look takes most of a second. Wait until one is under way.
    agent.memory.read_takes_ms.store(800, Ordering::SeqCst);
    tokio::time::sleep(Duration::from_millis(120)).await;
    // One is: asked for, and not done before the answer below is in.
    let reads = || agent.memory.reads.load(Ordering::SeqCst);
    let before = reads();
    let started = tokio::time::Instant::now();
    device.answer(&offer_id, false).await;
    device.expect_refusal("pairing_declined", Some("p1")).await;
    let took = started.elapsed();
    assert!(took < Duration::from_millis(400), "answered after {took:?}");
    assert_eq!(
        reads(),
        before,
        "no look was under way: a read finished meanwhile"
    );
    tokio::time::sleep(Duration::from_millis(900)).await;
    assert!(
        reads() > before,
        "no look was under way: none finished afterwards"
    );
    agent.memory.read_takes_ms.store(0, Ordering::SeqCst);
}

/// The two minutes for the press and the proof run from the moment the
/// offer is sent, not from before the agent's last look at a slow disk.
#[tokio::test]
async fn the_offers_time_runs_from_when_it_is_sent() {
    let waits = Waits {
        pairing: Duration::from_millis(400),
        hello: TOO_LONG * 6,
        recheck: TOO_LONG * 6,
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open();
    // The look before the offer takes 300 of those 400 ms.
    agent.memory.read_takes_ms.store(300, Ordering::SeqCst);
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;
    agent.memory.read_takes_ms.store(0, Ordering::SeqCst);

    // 250 ms after the offer arrived: well inside its time, and well past it
    // if the time had started before that look.
    tokio::time::sleep(Duration::from_millis(250)).await;
    device.answer(&offer_id, true).await;
    device.prove(&token, "p1").await;
    device.expect("hello").await;
    assert_eq!(agent.kept(), [token.as_str()]);
}

/// The look at the token on a trusted link runs by itself: a slow disk does
/// not hold the pings back, and the link stays.
#[tokio::test]
async fn a_slow_look_at_the_token_does_not_hold_the_pings_back() {
    let every = Duration::from_millis(300);
    let waits = Waits {
        ping: every,
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    let mut link = agent.trusted().await;
    let started = tokio::time::Instant::now();
    // Slow: most of the time a look is given, and it does come back.
    agent.memory.read_takes_ms.store(270, Ordering::SeqCst);

    // The first ping is due when the first look starts. It goes out then,
    // not when the look is done.
    let until = started + every * 6;
    let mut pings = Vec::new();
    while let Ok(message) = tokio::time::timeout_at(until, link.socket.next()).await {
        match message {
            Some(Ok(Message::Ping(_))) => {
                pings.push(started.elapsed());
                link.socket.flush().await.unwrap();
            }
            other => panic!("expected only pings, got {other:?}"),
        }
    }
    assert!(pings.len() >= 5, "{pings:?}");
    assert!(
        pings[0] < every * 3 / 2,
        "the first ping waited for the disk: {pings:?}"
    );
    agent.memory.read_takes_ms.store(0, Ordering::SeqCst);
    assert!(link.is_served().await);
}

/// A write that is waiting for the disk when its link is closed stores
/// nothing when its turn comes.
#[tokio::test]
async fn a_write_whose_link_is_gone_stores_nothing() {
    let patient = Waits {
        hello: TOO_LONG * 6,
        store: TOO_LONG * 6,
        ..Waits::default()
    };
    let agent = Agent::start(None, patient).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;
    device.answer(&offer_id, true).await;
    agent.memory.keep_waits.store(true, Ordering::SeqCst);
    device.prove(&token, "p1").await;
    while agent.memory.keeps.load(Ordering::SeqCst) == 0 {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }

    // The link is pushed out by newer ones from its own address.
    let mut newer = Vec::new();
    for _ in 0..MAX_UNTRUSTED + 1 {
        newer.push(agent.connect().await);
    }
    device.expect_closed().await;

    agent.memory.keep_waits.store(false, Ordering::SeqCst);
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(agent.kept().is_empty(), "stored for a link that was gone");
    assert!(agent.memory.token.lock().unwrap().is_none());
}

/// A write that is waiting for the disk when the pairing ends on another
/// link stores nothing when its turn comes.
#[tokio::test]
async fn a_write_that_waited_while_the_pairing_ended_stores_nothing() {
    let patient = Waits {
        hello: TOO_LONG * 6,
        store: TOO_LONG * 6,
        ..Waits::default()
    };
    let agent = Agent::start(None, patient).await;
    agent.memory.open();
    let mut first = agent.connect().await;
    let (offer_id, token) = first.offered().await;
    first.answer(&offer_id, true).await;
    let first_challenge = first.expect("auth.challenge").await;
    let mut second = agent.connect().await;
    second.hello().await;
    let second_challenge = second.expect("auth.challenge").await;

    // The pairing file cannot be removed in this test, so that only what
    // the agent remembers can keep the second write from storing.
    agent.memory.close_fails.store(true, Ordering::SeqCst);
    // The second link's write gets as far as the disk and waits there.
    agent.memory.keep_held.store(true, Ordering::SeqCst);
    agent.memory.keep_holds_next.store(true, Ordering::SeqCst);
    second.answer_challenge(&second_challenge, &token).await;
    while agent.memory.keeps.load(Ordering::SeqCst) == 0 {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    // The first link's write fails, and that ends the pairing.
    agent.memory.keep_fails_early.store(true, Ordering::SeqCst);
    first.answer_challenge(&first_challenge, &token).await;
    first.expect_refusal("pairing_failed", Some("x1")).await;

    // The disk lets the second write go on, and nothing is wrong with it now.
    agent.memory.keep_fails_early.store(false, Ordering::SeqCst);
    agent.memory.keep_held.store(false, Ordering::SeqCst);
    second.expect_refusal("not_paired", Some("x1")).await;
    assert!(
        agent.kept().is_empty(),
        "stored in a pairing that had ended"
    );
    assert!(agent.memory.token.lock().unwrap().is_none());
}

/// Two links prove the same accepted token. The first is still writing when
/// the offer's time runs out; the second is not told `not_paired` from what
/// it read before that write: it looks once more, and finds the token stored.
#[tokio::test]
async fn a_late_proof_waits_for_a_write_that_was_under_way() {
    let waits = Waits {
        pairing: Duration::from_millis(300),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open();
    let mut first = agent.connect().await;
    let (offer_id, token) = first.offered().await;
    first.answer(&offer_id, true).await;
    first.expect("auth.challenge").await;
    let mut second = agent.connect().await;
    second.hello().await;
    let challenge = second.expect("auth.challenge").await;

    // Past the offer's time. The second link's first look finds no token;
    // by its second look the first link's write, begun in time, has landed.
    tokio::time::sleep(Duration::from_millis(350)).await;
    let next = agent.memory.reads.load(Ordering::SeqCst) + 2;
    *agent.memory.stored_from_read.lock().unwrap() = Some((next, token.clone()));
    second.answer_challenge(&challenge, &token).await;
    assert_is_agent_hello(&second.expect("hello").await);
}

/// A trusted link that never stops sending is closed by `unpair` like any
/// other: what the look found is acted on before the next frame is read.
#[tokio::test]
async fn unpair_closes_a_trusted_link_that_sends_without_a_pause() {
    let every = Duration::from_millis(100);
    let waits = Waits {
        ping: every,
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    *agent.memory.token.lock().unwrap() = Some(TOKEN.to_string());
    // A link that can have megabytes of frames under way at once: more than
    // the agent reads in one go, so its socket is never found empty.
    let socket = TcpSocket::new_v4().unwrap();
    socket.set_send_buffer_size(8 * 1024 * 1024).unwrap();
    let stream = socket.connect(agent.address).await.unwrap();
    let url = format!("ws://{}/ws", agent.address);
    let (socket, _) = client_async(url, stream).await.unwrap();
    let mut link = Client {
        socket,
        seen: String::new(),
        proved: None,
    };
    link.login(TOKEN).await.unwrap();
    *agent.memory.token.lock().unwrap() = None;

    // Frames back to back, with nothing the agent answers, so that one is
    // always waiting to be read.
    let started = tokio::time::Instant::now();
    let frame = json!({"v": 0, "type": "action.run", "id": "r", "ts": 1, "from": "device",
                       "payload": {"action_id": "open-something"}})
    .to_string();
    let mut closed_after = None;
    while started.elapsed() < every * 20 {
        let mut failed = false;
        for _ in 0..5_000 {
            failed |= link
                .socket
                .feed(Message::text(frame.clone()))
                .await
                .is_err();
        }
        if failed || link.socket.flush().await.is_err() {
            closed_after = Some(started.elapsed());
            break;
        }
    }
    let closed_after = closed_after.expect("a link that keeps sending was never closed");
    assert!(
        closed_after < every * 8,
        "closed only after {closed_after:?}"
    );
    assert!(agent.log().contains("no longer the stored one"));
}

/// An offer lives two minutes from when it was sent, which can be longer
/// than its pairing file is fresh. A link from another address that finds
/// the file too old is turned away and leaves the offer, and its file, alone.
#[tokio::test]
async fn an_offer_that_is_out_is_not_ended_by_another_link_finding_the_file_old() {
    let agent = Agent::start(None, impatient(Duration::from_millis(30))).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;

    // From here the pairing file is more than two minutes old.
    let next = agent.memory.reads.load(Ordering::SeqCst) + 1;
    agent.memory.old_from_read.store(next, Ordering::SeqCst);
    let mut other = agent.connect_from("127.0.0.2").await;
    other.hello().await;
    other.expect_refusal("not_paired", Some("h1")).await;
    tokio::time::sleep(Duration::from_millis(150)).await;
    assert!(
        agent.memory.is_open(),
        "the file of an offer that is out was removed"
    );

    device.answer(&offer_id, true).await;
    device.prove(&token, "p1").await;
    device.expect("hello").await;
    assert_eq!(agent.kept(), [token.as_str()]);
}

/// A proof after the offer's time: the agent looks once more for a write
/// that was under way. If that look fails, it does not know, and says so.
#[tokio::test]
async fn a_late_proof_whose_second_look_fails_is_unavailable() {
    let waits = Waits {
        pairing: Duration::from_millis(300),
        recheck: Duration::from_millis(10),
        ..Waits::default()
    };
    let agent = Agent::start(None, waits).await;
    agent.memory.open();
    let mut device = agent.connect().await;
    let (offer_id, token) = device.offered().await;
    device.answer(&offer_id, true).await;
    let challenge = device.expect("auth.challenge").await;
    tokio::time::sleep(Duration::from_millis(350)).await;

    // The first look after the proof works; the one after it fails twice.
    let next = agent.memory.reads.load(Ordering::SeqCst) + 2;
    agent
        .memory
        .fail_two_from_read
        .store(next, Ordering::SeqCst);
    device.answer_challenge(&challenge, &token).await;
    device.expect_refusal("unavailable", Some("x1")).await;
    assert!(agent.kept().is_empty());
}
