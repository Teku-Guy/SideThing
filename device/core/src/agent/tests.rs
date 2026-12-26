//! The link against an agent that a test plays step by step, over a stream in
//! memory and with tokio's time paused: a wait of two minutes takes none, and
//! the time a wait took can be measured exactly.

use std::sync::Mutex;

use serde_json::{json, Value};
use tokio::io::{duplex, AsyncReadExt as _, DuplexStream};
use tokio::sync::mpsc;
use tokio::time::advance;
use tokio_tungstenite::accept_hdr_async;
use tokio_tungstenite::tungstenite::handshake::server::{Request, Response};

use super::*;
use crate::clock::{Clock as _, FakeClock};
use crate::pomodoro::{Block, BlockPhase, Pomodoro};
use crate::tokens::Disk;
use sidething_protocol::AgentPairPayload;

const NOW_MS: u64 = 1_800_000_000_000;

fn old() -> Token {
    Token::from_bytes(&[0x01; 32])
}

fn new() -> Token {
    Token::from_bytes(&[0x02; 32])
}

fn other() -> Token {
    Token::from_bytes(&[0x03; 32])
}

/// The token file as text, with switches for what can go wrong.
#[derive(Clone, Default)]
struct FakeDisk(Arc<DiskState>);

#[derive(Default)]
struct DiskState {
    text: Mutex<Option<String>>,
    read_fails: AtomicBool,
    write_fails: AtomicBool,
    /// Every write waits while this is set.
    hangs: AtomicBool,
}

impl FakeDisk {
    fn text(&self) -> String {
        self.0.text.lock().unwrap().clone().unwrap_or_default()
    }

    /// What a core that starts now would find.
    fn tokens(&self) -> Tokens {
        TokenStore::new(self.clone()).read("desktop").unwrap()
    }
}

impl Disk for FakeDisk {
    fn read(&self) -> io::Result<Option<String>> {
        match self.0.read_fails.load(Ordering::SeqCst) {
            true => Err(io::Error::other("the disk is on fire")),
            false => Ok(self.0.text.lock().unwrap().clone()),
        }
    }

    fn write(&self, text: &str) -> io::Result<()> {
        while self.0.hangs.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(1));
        }
        if self.0.write_fails.load(Ordering::SeqCst) {
            return Err(io::Error::other("the disk is full"));
        }
        *self.0.text.lock().unwrap() = Some(text.to_owned());
        Ok(())
    }
}

/// What the link dials: each time a new stream, whose other end the test gets.
struct Pipe {
    ends: mpsc::UnboundedSender<DuplexStream>,
    dialled: Arc<Mutex<Vec<Instant>>>,
    /// Whether anybody answers.
    up: Arc<AtomicBool>,
    /// Whether a connect hangs instead of failing.
    hangs: Arc<AtomicBool>,
}

impl Dial for Pipe {
    type Io = DuplexStream;

    fn address(&self) -> SocketAddr {
        "192.0.2.7:7420".parse().unwrap()
    }

    async fn dial(&self) -> io::Result<DuplexStream> {
        self.dialled.lock().unwrap().push(Instant::now());
        if self.hangs.load(Ordering::SeqCst) {
            std::future::pending::<()>().await;
        }
        if !self.up.load(Ordering::SeqCst) {
            return Err(io::Error::from(io::ErrorKind::ConnectionRefused));
        }
        let (ours, theirs) = duplex(256 * 1024);
        self.ends.send(theirs).unwrap();
        Ok(ours)
    }
}

/// A core with one agent configured, and the test in the agent's place.
struct Core {
    hub: Arc<Hub>,
    clock: FakeClock,
    disk: FakeDisk,
    ends: mpsc::UnboundedReceiver<DuplexStream>,
    dialled: Arc<Mutex<Vec<Instant>>>,
    up: Arc<AtomicBool>,
    hangs: Arc<AtomicBool>,
    link: JoinHandle<()>,
}

impl Drop for Core {
    fn drop(&mut self) {
        self.link.abort();
        // A thread that still waits would keep the runtime from stopping.
        self.disk.0.hangs.store(false, Ordering::SeqCst);
    }
}

fn holding(stored: Option<Token>, pending: Option<Token>) -> FakeDisk {
    let disk = FakeDisk::default();
    let tokens = Tokens { stored, pending };
    TokenStore::new(disk.clone())
        .write("desktop", &tokens, &AtomicBool::new(true))
        .unwrap();
    disk
}

impl Core {
    /// `up` is whether the agent answers from the start.
    fn start(disk: FakeDisk, up: bool) -> Core {
        Core::start_with(disk, up, random)
    }

    fn start_with(disk: FakeDisk, up: bool, random: fn() -> io::Result<[u8; 32]>) -> Core {
        let clock = FakeClock::new();
        let block = Block {
            phase: BlockPhase::Work,
            minutes: 50,
        };
        let timer = Pomodoro::new(vec![block], &clock).unwrap();
        let rigs = vec!["desktop".to_owned()];
        let hub = Hub::with_agents(timer, Arc::new(clock.clone()), rigs, true);
        let (sender, ends) = mpsc::unbounded_channel();
        let pipe = Pipe {
            ends: sender,
            dialled: Arc::default(),
            up: Arc::new(AtomicBool::new(up)),
            hangs: Arc::default(),
        };
        let (dialled, up, hangs) = (
            Arc::clone(&pipe.dialled),
            Arc::clone(&pipe.up),
            Arc::clone(&pipe.hangs),
        );
        let mut link = AgentLink::new(
            "desktop".to_owned(),
            pipe,
            Arc::clone(&hub),
            Arc::new(clock.clone()),
            Arc::new(TokenStore::new(disk.clone())),
        );
        link.random = random;
        Core {
            hub,
            clock,
            disk,
            ends,
            dialled,
            up,
            hangs,
            link: tokio::spawn(link.run()),
        }
    }

    /// The core's next connection, upgraded.
    async fn accept(&mut self) -> Peer {
        let stream = self.ends.recv().await.unwrap();
        #[allow(clippy::result_large_err)]
        let check = |request: &Request, response: Response| {
            assert_eq!(request.uri().path(), "/ws");
            assert!(request.headers().get("origin").is_none(), "no Origin");
            Ok(response)
        };
        Peer {
            socket: accept_hdr_async(stream, check).await.unwrap(),
            hello: String::new(),
            nonce: Nonce::from_bytes(&[0; 32]),
            sent: 0,
        }
    }

    /// The next connection, with the core's `hello` read.
    async fn greeted(&mut self) -> Peer {
        let mut peer = self.accept().await;
        peer.read_hello().await;
        peer
    }

    /// The next connection, logged in with `token`. It ends when it is dropped.
    async fn trusted(&mut self, token: &Token) -> Peer {
        let mut peer = self.greeted().await;
        peer.trust(token).await;
        peer
    }

    fn state(&self) -> AgentLinkState {
        self.hub.agent_state("desktop").unwrap()
    }

    /// Wait for a state. Looks a thousand times, a millisecond apart.
    async fn until(&self, wanted: AgentLinkState) {
        for _ in 0..1_000 {
            if self.state() == wanted {
                return;
            }
            sleep(Duration::from_millis(1)).await;
        }
        panic!("it stayed {:?}, not {wanted:?}", self.state());
    }

    /// Wait for the prompt and return its name.
    async fn prompt(&self) -> String {
        for _ in 0..1_000 {
            if let AgentLinkState::Pairing { offer, .. } = self.state() {
                return offer;
            }
            sleep(Duration::from_millis(1)).await;
        }
        panic!("no prompt, it stayed {:?}", self.state());
    }

    /// Wait until the file holds this.
    async fn until_on_disk(&self, stored: Option<Token>, pending: Option<Token>) {
        let wanted = Tokens { stored, pending };
        for _ in 0..1_000 {
            if self.disk.tokens() == wanted {
                return;
            }
            sleep(Duration::from_millis(1)).await;
        }
        panic!("the file does not hold what it should");
    }

    fn answer(&self, offer: &str, accepted: bool) -> Result<(), &'static str> {
        self.hub.answer_pairing(&AgentPairPayload {
            rig: "desktop".to_owned(),
            offer: offer.to_owned(),
            accepted,
        })
    }
}

/// The agent's end of one connection.
struct Peer {
    socket: WebSocketStream<DuplexStream>,
    /// The `id` and the nonce of the core's `hello`.
    hello: String,
    nonce: Nonce,
    sent: u32,
}

impl Peer {
    async fn next(&mut self) -> Value {
        loop {
            match self.socket.next().await.expect("open").expect("readable") {
                Message::Text(text) => return serde_json::from_str(text.as_str()).unwrap(),
                Message::Ping(_) | Message::Pong(_) => {}
                other => panic!("expected a frame, got {other:?}"),
            }
        }
    }

    async fn text(&mut self, text: String) {
        self.socket.send(Message::text(text)).await.unwrap();
    }

    async fn send(&mut self, kind: &str, re: Option<&str>, payload: Value) -> String {
        self.sent += 1;
        let id = format!("a{}", self.sent);
        let mut frame = json!({
            "v": 0, "type": kind, "id": id, "ts": 1, "from": "agent:desktop", "payload": payload,
        });
        if let Some(re) = re {
            frame["re"] = json!(re);
        }
        self.text(frame.to_string()).await;
        id
    }

    async fn error(&mut self, code: &str) {
        self.send("error", None, json!({"code": code, "message": "no"}))
            .await;
    }

    async fn read_hello(&mut self) {
        let hello = self.next().await;
        assert_eq!(hello["type"], "hello");
        assert_eq!(hello["from"], "device");
        assert_eq!(hello["payload"]["role"], "core");
        assert_ne!(hello["payload"]["version"], "");
        self.hello = hello["id"].as_str().unwrap().to_owned();
        self.nonce = Nonce::new(hello["payload"]["nonce"].as_str().unwrap()).unwrap();
    }

    async fn offer(&mut self, token: &Token) -> String {
        let hello = self.hello.clone();
        let payload = json!({"rig": "desktop", "token": token.expose()});
        self.send("pair.offer", Some(&hello), payload).await
    }

    /// Challenge the core with `token`, as an answer to frame `re`.
    async fn challenge(&mut self, token: &Token, re: &str) -> String {
        let nonce = Nonce::from_bytes(&[0xa9; 32]);
        let proof = proof(token, Prover::Agent, &self.nonce, &nonce);
        self.send(
            "auth.challenge",
            Some(re),
            json!({"nonce": nonce, "proof": proof}),
        )
        .await
    }

    /// Challenge, and read a right proof of `token`.
    async fn prove(&mut self, token: &Token, re: &str) {
        let challenge = self.challenge(token, re).await;
        let answer = self.next().await;
        assert_eq!(answer["type"], "auth.proof");
        assert_eq!(answer["re"], challenge.as_str());
        let nonce = Nonce::from_bytes(&[0xa9; 32]);
        let expected = proof(token, Prover::Core, &self.nonce, &nonce);
        assert_eq!(answer["payload"]["proof"], json!(expected));
    }

    async fn agent_hello(&mut self) {
        let hello = self.hello.clone();
        self.send(
            "hello",
            Some(&hello),
            json!({"role": "agent", "rig": "desktop", "version": "9.9.9",
                   "time_ms": NOW_MS, "utc_offset_min": -480}),
        )
        .await;
    }

    /// The whole login of a paired core.
    async fn trust(&mut self, token: &Token) {
        let hello = self.hello.clone();
        self.prove(token, &hello).await;
        self.agent_hello().await;
    }

    /// The core closes the link, having sent no frame first. Returns how long
    /// that took.
    async fn closed(&mut self) -> Duration {
        let before = Instant::now();
        loop {
            match self.socket.next().await {
                None | Some(Err(_)) => return before.elapsed(),
                Some(Ok(Message::Ping(_) | Message::Pong(_))) => {}
                Some(Ok(other)) => panic!("expected the end of the link, got {other:?}"),
            }
        }
    }
}

const SOON: Duration = Duration::from_millis(100);

/// About this long: the steps of a test take a few milliseconds of its time.
fn about(took: Duration, seconds: u64) {
    let wanted = Duration::from_secs(seconds);
    assert!(
        took + SOON >= wanted && took <= wanted + SOON,
        "{took:?}, not {wanted:?}"
    );
}

#[tokio::test(start_paused = true)]
async fn a_right_agent_is_trusted_and_sets_the_clock() {
    let mut core = Core::start(holding(Some(old()), None), true);
    assert_eq!(core.state(), AgentLinkState::Connecting);
    let mut agent = core.greeted().await;
    let hello = agent.hello.clone();
    agent.prove(&old(), &hello).await;
    sleep(SOON).await;
    assert_eq!(core.state(), AgentLinkState::Connecting, "not before hello");
    assert_ne!(core.clock.unix_ms(), NOW_MS);
    agent.agent_hello().await;
    core.until(AgentLinkState::Online).await;
    assert_eq!(core.clock.unix_ms(), NOW_MS);
    assert_eq!(core.clock.utc_offset_min(), Some(-480));
}

/// What the agent says is playing reaches the hub, and a UI's command
/// reaches the agent.
#[tokio::test(start_paused = true)]
async fn media_passes_both_ways_on_a_trusted_link() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.trusted(&old()).await;
    core.until(AgentLinkState::Online).await;
    let mut ui = core.hub.watch();

    let playing = json!({
        "source": "spotify", "app": "Spotify", "title": "Song", "artist": "Band",
        "position_ms": 5, "duration_ms": 1000, "playing": true, "can_seek": true,
    });
    agent.send("media.state", None, playing.clone()).await;
    let told = loop {
        let frame: Value = serde_json::from_str(&ui.recv().await.unwrap()).unwrap();
        if frame["type"] == "media.state" {
            break frame;
        }
    };
    assert_eq!(told["from"], "agent:desktop");
    assert_eq!(told["payload"], playing);

    let command = r#"{"v":0,"type":"media.command","id":"m1","ts":1,"from":"ui","payload":{"source":"spotify","command":"play_pause"}}"#;
    assert!(core.hub.take_from_ui(command).is_empty(), "passed on");
    let got = agent.next().await;
    assert_eq!(got["type"], "media.command");
    assert_eq!(got["from"], "device");
    assert_eq!(
        got["payload"],
        json!({"source": "spotify", "command": "play_pause"})
    );
}

/// A cover that came whole is served, and the state that names it says
/// where. One that did not come whole is not named at all.
#[tokio::test(start_paused = true)]
async fn a_cover_in_pieces_is_kept_and_named_to_the_ui() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.trusted(&old()).await;
    core.until(AgentLinkState::Online).await;
    let mut ui = core.hub.watch();
    let playing = |art: &str| {
        json!({
            "source": "spotify", "app": "Spotify", "title": "Song", "artist": "Band",
            "position_ms": 5, "duration_ms": 1000, "playing": true, "can_seek": true,
            "art_url": art,
        })
    };
    let piece = |key: &str, part: u32, data: &str| json!({"key": key, "mime": "image/png", "part": part, "parts": 2, "data": data});
    let mut told = async |agent: &mut Peer, art: &str| {
        agent.send("media.state", None, playing(art)).await;
        loop {
            let frame: Value = serde_json::from_str(&ui.recv().await.unwrap()).unwrap();
            if frame["type"] == "media.state" {
                break frame["payload"].clone();
            }
        }
    };

    let key = "00112233aabbccdd";
    agent
        .send("media.art", None, piece(key, 0, "iVBORw=="))
        .await;
    agent.send("media.art", None, piece(key, 1, "AQID")).await;
    let state = told(&mut agent, "art:00112233aabbccdd").await;
    assert_eq!(state["art_url"], "/art/00112233aabbccdd");
    let (mime, bytes) = core.hub.cover(key).expect("kept");
    assert_eq!(mime, "image/png");
    assert_eq!(&bytes[..], [0x89, b'P', b'N', b'G', 1, 2, 3]);

    // The second piece first: the picture is dropped and not named.
    let other = "ffffffffffffffff";
    agent.send("media.art", None, piece(other, 1, "AQID")).await;
    let state = told(&mut agent, "art:ffffffffffffffff").await;
    assert_eq!(state.get("art_url"), None, "{state}");
    assert!(core.hub.cover(other).is_none());
}

#[test]
fn base64_is_read_strictly() {
    assert_eq!(from_base64(""), Some(vec![]));
    assert_eq!(from_base64("Zg=="), Some(b"f".to_vec()));
    assert_eq!(from_base64("Zm8="), Some(b"fo".to_vec()));
    assert_eq!(from_base64("Zm9vYmFy"), Some(b"foobar".to_vec()));
    assert_eq!(from_base64("+/8="), Some(vec![0xFB, 0xFF]));
    for bad in ["Zg", "Zg=a", "Z===", "Zm9v=mFy", "Zm9*"] {
        assert_eq!(from_base64(bad), None, "{bad}");
    }
}

#[tokio::test(start_paused = true)]
async fn two_links_never_use_the_same_nonce() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let first = core.greeted().await.nonce;
    let second = core.greeted().await.nonce;
    assert_ne!(first, second);
}

/// Issue #59, item 8.
#[tokio::test(start_paused = true)]
async fn an_agent_hello_that_comes_too_early_counts_for_nothing() {
    for step in [
        "after hello",
        "with an offer out",
        "after an accepted offer",
    ] {
        let mut core = Core::start(holding(Some(old()), Some(new())), true);
        let unset = core.clock.unix_ms();
        let mut agent = core.greeted().await;
        if step != "after hello" {
            agent.offer(&other()).await;
            let offer = core.prompt().await;
            if step == "after an accepted offer" {
                core.answer(&offer, true).unwrap();
                assert_eq!(agent.next().await["payload"]["accepted"], true);
            }
        }
        agent.agent_hello().await;
        agent.closed().await;
        core.until(AgentLinkState::Offline).await;
        assert_eq!(core.clock.unix_ms(), unset, "{step}");
        assert_eq!(core.disk.tokens().stored, Some(old()), "{step}");
    }
}

#[tokio::test(start_paused = true)]
async fn a_hello_that_is_not_an_agents_is_not_trusted() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    let hello = agent.hello.clone();
    agent.prove(&old(), &hello).await;
    let payload = json!({"role": "core", "version": "1", "time_ms": NOW_MS});
    agent.send("hello", Some(&hello), payload).await;
    agent.closed().await;
    core.until(AgentLinkState::Offline).await;
    assert_ne!(core.clock.unix_ms(), NOW_MS);
}

#[tokio::test(start_paused = true)]
async fn an_agent_with_another_token_gets_nothing_and_costs_nothing() {
    for held in [Some(old()), None] {
        let mut core = Core::start(holding(held.clone(), None), true);
        let mut agent = core.greeted().await;
        let hello = agent.hello.clone();
        agent.challenge(&other(), &hello).await;
        agent.closed().await;
        core.until(PAIRED_ELSEWHERE).await;
        assert_eq!(core.disk.tokens().stored, held);
        // It tries again, and the right agent is still welcome.
        if let Some(held) = held {
            let _trusted = core.trusted(&held).await;
            core.until(AgentLinkState::Online).await;
        }
    }
}

#[tokio::test(start_paused = true)]
async fn it_reconnects_with_one_backoff_that_starts_again_after_trust() {
    let mut core = Core::start(holding(Some(old()), None), false);
    core.until(AgentLinkState::Offline).await;
    sleep(Duration::from_secs(100)).await;
    let gaps = |dialled: &[Instant]| -> Vec<u64> {
        let gap = |pair: &[Instant]| (pair[1] - pair[0]).as_secs();
        dialled.windows(2).map(gap).collect()
    };
    let dialled = core.dialled.lock().unwrap().clone();
    assert_eq!(gaps(&dialled), [1, 2, 4, 8, 16, 30, 30]);
    assert_eq!(core.state(), AgentLinkState::Offline, "not `connecting`");

    // The agent starts, is trusted, and restarts.
    core.up.store(true, Ordering::SeqCst);
    let mut agent = core.greeted().await;
    agent.trust(&old()).await;
    core.until(AgentLinkState::Online).await;
    drop(agent);
    core.until(AgentLinkState::Offline).await;
    let before = Instant::now();
    let mut agent = core.greeted().await;
    about(before.elapsed(), 1);
    // This one refuses, so the next wait is longer.
    agent.error("unavailable").await;
    core.until(UNAVAILABLE).await;
    let before = Instant::now();
    let _trusted = core.trusted(&old()).await;
    about(before.elapsed(), 2);
    core.until(AgentLinkState::Online).await;
}

#[tokio::test(start_paused = true)]
async fn an_offer_nobody_answers_stores_nothing() {
    let mut core = Core::start(FakeDisk::default(), true);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    core.prompt().await;
    about(agent.closed().await, 120);
    core.until(NOT_PAIRED).await;
    assert_eq!(core.disk.text(), "", "nothing was written");
}

#[tokio::test(start_paused = true)]
async fn an_agent_that_ends_the_offer_first_is_still_not_answered() {
    for (closes_after, shown) in [
        (Duration::from_millis(119_990), NOT_PAIRED),
        (Duration::from_secs(110), AgentLinkState::Offline),
    ] {
        let mut core = Core::start(FakeDisk::default(), true);
        let mut agent = core.greeted().await;
        agent.offer(&new()).await;
        core.prompt().await;
        sleep(closes_after).await;
        drop(agent);
        let _next = core.greeted().await;
        assert_eq!(core.state(), shown, "{closes_after:?}");
    }
}

#[tokio::test(start_paused = true)]
async fn a_no_that_does_not_reach_the_agent_is_still_a_no() {
    let mut core = Core::start(FakeDisk::default(), true);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.answer(&offer, false).unwrap();
    drop(agent);
    let _next = core.greeted().await;
    assert_eq!(core.state(), NOT_PAIRED);
}

/// The paused time stands still while the source holds its thread, so this
/// test moves it by hand.
#[tokio::test(start_paused = true)]
async fn a_random_source_that_waits_is_shown_as_offline() {
    static WAITS: AtomicBool = AtomicBool::new(true);
    fn slow() -> io::Result<[u8; 32]> {
        while WAITS.load(Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(1));
        }
        random()
    }
    /// Lets the thread go when the test fails too.
    struct Release;
    impl Drop for Release {
        fn drop(&mut self) {
            WAITS.store(false, Ordering::SeqCst);
        }
    }
    let release = Release;
    let mut core = Core::start_with(holding(Some(old()), None), true, slow);
    for shown in [AgentLinkState::Connecting, AgentLinkState::Offline] {
        for _ in 0..100 {
            tokio::task::yield_now().await;
        }
        assert_eq!(core.state(), shown);
        advance(CONNECT_WAIT + SOON).await;
    }
    drop(release);
    let _trusted = core.trusted(&old()).await;
    core.until(AgentLinkState::Online).await;
}

#[tokio::test(start_paused = true)]
async fn a_hello_after_the_proof_needs_the_right_re_and_sender() {
    for (re, from) in [
        (Some("another"), "agent:desktop"),
        (None, "agent:desktop"),
        (Some("c1"), "device"),
        (Some("c1"), "ui"),
    ] {
        let mut core = Core::start(holding(Some(old()), Some(new())), true);
        let mut agent = core.greeted().await;
        assert_eq!(agent.hello, "c1");
        agent.prove(&new(), "c1").await;
        let mut hello = json!({
            "v": 0, "type": "hello", "id": "x", "ts": 1, "from": from,
            "payload": {"role": "agent", "rig": "desktop", "version": "1", "time_ms": NOW_MS},
        });
        if let Some(re) = re {
            hello["re"] = json!(re);
        }
        agent.text(hello.to_string()).await;
        assert!(agent.closed().await < SOON, "{re:?} {from}");
        core.until(AgentLinkState::Offline).await;
        assert_ne!(core.clock.unix_ms(), NOW_MS);
        assert_eq!(core.disk.tokens().pending, Some(new()), "not settled");
    }
}

#[tokio::test(start_paused = true)]
async fn a_challenge_after_an_accepted_offer_answers_the_answer() {
    let mut core = Core::start(FakeDisk::default(), true);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.answer(&offer, true).unwrap();
    agent.next().await;
    // The `id` of the hello, which is right only on a link with no offer.
    let hello = agent.hello.clone();
    agent.challenge(&new(), &hello).await;
    assert!(agent.closed().await < SOON);
    core.until(AgentLinkState::Offline).await;
}

#[tokio::test(start_paused = true)]
async fn a_reflected_proof_or_swapped_nonces_prove_nothing() {
    let theirs = Nonce::from_bytes(&[0xa9; 32]);
    let mut core = Core::start(holding(Some(old()), None), true);
    // The core's own proof on an earlier link is sent back on the next one.
    let mut agent = core.greeted().await;
    let hello = agent.hello.clone();
    let challenge = agent.challenge(&old(), &hello).await;
    let earlier = agent.next().await;
    assert_eq!(earlier["re"], challenge.as_str());
    let earlier = earlier["payload"]["proof"].clone();
    drop(agent);
    for case in ["earlier", "this link's", "swapped"] {
        let mut agent = core.greeted().await;
        let proof = match case {
            "earlier" => earlier.clone(),
            "this link's" => json!(proof(&old(), Prover::Core, &agent.nonce, &theirs)),
            _ => json!(proof(&old(), Prover::Agent, &theirs, &agent.nonce)),
        };
        let hello = agent.hello.clone();
        let payload = json!({"nonce": theirs, "proof": proof});
        agent.send("auth.challenge", Some(&hello), payload).await;
        assert!(agent.closed().await < SOON, "{case}");
        core.until(PAIRED_ELSEWHERE).await;
    }
}

#[tokio::test(start_paused = true)]
async fn a_frame_that_is_too_large_before_trust_ends_the_link() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    // A good challenge but for its size: an unknown payload field is ignored.
    let nonce = Nonce::from_bytes(&[0xa9; 32]);
    let proof = proof(&old(), Prover::Agent, &agent.nonce, &nonce);
    let frame = json!({
        "v": 0, "type": "auth.challenge", "id": "x", "re": agent.hello, "ts": 1,
        "from": "agent:desktop",
        "payload": {"nonce": nonce, "proof": proof, "more": "x".repeat(MAX_FRAME_BYTES)},
    });
    // The core may close while this is still being written.
    let _ = agent.socket.send(Message::text(frame.to_string())).await;
    assert!(agent.closed().await < SOON);
    core.until(AgentLinkState::Offline).await;
}

#[tokio::test(start_paused = true)]
async fn a_hello_without_a_time_leaves_the_clock_alone() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let before = core.clock.unix_ms();
    let mut agent = core.greeted().await;
    let hello = agent.hello.clone();
    agent.prove(&old(), &hello).await;
    let payload = json!({"role": "agent", "rig": "desktop", "version": "1"});
    agent.send("hello", Some(&hello), payload).await;
    core.until(AgentLinkState::Online).await;
    assert_eq!(core.clock.unix_ms(), before);
}

#[tokio::test(start_paused = true)]
async fn a_prompt_says_when_a_yes_replaces_a_pairing() {
    for (stored, wanted) in [(Some(old()), true), (None, false)] {
        // A pending token alone is no pairing.
        let mut core = Core::start(holding(stored, Some(other())), true);
        let mut agent = core.greeted().await;
        agent.offer(&new()).await;
        let offer = core.prompt().await;
        let replaces = wanted;
        assert_eq!(core.state(), AgentLinkState::Pairing { offer, replaces });
    }
}

impl Core {
    /// Offer on every link until the person is asked. Returns how long that
    /// took, the link and the prompt. Until then `shown` has to stay.
    async fn asked_again(&mut self, shown: &AgentLinkState) -> (Duration, Peer, String) {
        let before = Instant::now();
        loop {
            let mut agent = self.greeted().await;
            agent.offer(&new()).await;
            sleep(SOON).await;
            if let AgentLinkState::Pairing { offer, .. } = self.state() {
                return (before.elapsed(), agent, offer);
            }
            assert_eq!(self.state(), *shown);
            assert_eq!(agent.closed().await, Duration::ZERO, "closed, no answer");
        }
    }
}

/// Between `seconds` and one longest backoff more.
fn held_for(took: Duration, seconds: u64) {
    let wanted = Duration::from_secs(seconds);
    // The wait began up to 5 seconds earlier, while the no was sent.
    let earliest = wanted - ANSWER_WAIT - SOON;
    let latest = wanted + BACKOFF_MAX + ANSWER_WAIT;
    assert!(
        took >= earliest && took <= latest,
        "{took:?}, not {wanted:?}"
    );
}

#[tokio::test(start_paused = true)]
async fn after_a_no_the_person_is_not_asked_for_longer_each_time() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let (at_once, mut agent, mut offer) = core.asked_again(&NOT_PAIRED).await;
    assert!(at_once < Duration::from_secs(1), "{at_once:?}");
    for seconds in [60, 120, 240, 480, 900, 900] {
        core.answer(&offer, false).unwrap();
        assert_eq!(agent.next().await["payload"]["accepted"], false);
        drop(agent);
        let took;
        (took, agent, offer) = core.asked_again(&NOT_PAIRED).await;
        held_for(took, seconds);
    }
    // In the middle of a wait the right agent is still trusted, and that ends
    // the wait and makes the next one short again.
    core.answer(&offer, false).unwrap();
    drop(agent);
    let trusted = core.trusted(&old()).await;
    core.until(AgentLinkState::Online).await;
    drop(trusted);
    core.until(AgentLinkState::Offline).await;
    let (at_once, agent, offer) = core.asked_again(&AgentLinkState::Offline).await;
    assert!(at_once < Duration::from_secs(2), "{at_once:?}");
    core.answer(&offer, false).unwrap();
    drop(agent);
    held_for(core.asked_again(&NOT_PAIRED).await.0, 60);
}

#[tokio::test(start_paused = true)]
async fn an_unanswered_offer_holds_the_next_one_back_too() {
    // Ended by the core, and by the agent just before that.
    for ends_after in [None, Some(Duration::from_millis(119_990))] {
        let mut core = Core::start(FakeDisk::default(), true);
        let mut agent = core.greeted().await;
        agent.offer(&new()).await;
        core.prompt().await;
        match ends_after {
            None => about(agent.closed().await, 120),
            Some(time) => sleep(time).await,
        }
        drop(agent);
        core.until(NOT_PAIRED).await;
        held_for(core.asked_again(&NOT_PAIRED).await.0, 60);
    }
}

#[tokio::test(start_paused = true)]
async fn a_yes_that_could_not_be_saved_stays_on_the_screen() {
    let mut core = Core::start(FakeDisk::default(), true);
    core.disk.0.write_fails.store(true, Ordering::SeqCst);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.answer(&offer, true).unwrap();
    agent.closed().await;
    core.until(DEVICE_STORAGE).await;
    core.greeted().await.error("not_paired").await;
    held_for(core.asked_again(&DEVICE_STORAGE).await.0, 60);
}

#[tokio::test(start_paused = true)]
async fn a_token_file_that_can_be_written_again_is_not_a_storage_problem_any_more() {
    let mut core = Core::start(FakeDisk::default(), true);
    core.disk.0.write_fails.store(true, Ordering::SeqCst);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.answer(&offer, true).unwrap();
    agent.closed().await;
    core.until(DEVICE_STORAGE).await;
    // While it still fails, nothing changes.
    let mut watch = core.hub.watch();
    core.greeted().await.error("not_paired").await;
    let mut agent = core.greeted().await;
    assert_eq!(core.state(), DEVICE_STORAGE);
    assert!(watch.try_recv().is_err());

    core.disk.0.write_fails.store(false, Ordering::SeqCst);
    agent.error("not_paired").await;
    let mut agent = core.greeted().await;
    assert_eq!(core.state(), AgentLinkState::Offline);
    agent.error("not_paired").await;
    core.until(NOT_PAIRED).await;
}

#[tokio::test(start_paused = true)]
async fn a_token_file_that_can_be_read_again_is_not_a_storage_problem_any_more() {
    let disk = FakeDisk::default();
    disk.0.read_fails.store(true, Ordering::SeqCst);
    let mut core = Core::start(disk, true);
    core.until(DEVICE_STORAGE).await;
    core.disk.0.read_fails.store(false, Ordering::SeqCst);
    let mut agent = core.greeted().await;
    assert_eq!(core.state(), AgentLinkState::Offline);
    agent.error("not_paired").await;
    core.until(NOT_PAIRED).await;
}

#[tokio::test(start_paused = true)]
async fn a_no_is_sent_and_stores_nothing() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    let asked = agent.offer(&new()).await;
    let offer = core.prompt().await;
    assert_eq!(core.answer(&offer, false), Ok(()));
    let answer = agent.next().await;
    assert_eq!(answer["type"], "pair.answer");
    assert_eq!(answer["re"], asked.as_str());
    assert_eq!(answer["payload"]["accepted"], false);
    assert_eq!(core.state(), NOT_PAIRED, "the prompt is gone at once");
    about(agent.closed().await, 5);
    assert_eq!(core.disk.tokens(), holding(Some(old()), None).tokens());
}

#[tokio::test(start_paused = true)]
async fn a_press_is_written_down_before_the_answer_and_stored_after_the_hello() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    let asked = agent.offer(&new()).await;
    let offer = core.prompt().await;
    assert!(
        core.disk.tokens().pending.is_none(),
        "nothing before a press"
    );
    assert_eq!(core.answer(&offer, true), Ok(()));
    let answer = agent.next().await;
    // The very moment the agent hears of it.
    let both = Tokens {
        stored: Some(old()),
        pending: Some(new()),
    };
    assert_eq!(core.disk.tokens(), both);
    assert_eq!(answer["re"], asked.as_str());
    assert_eq!(answer["payload"]["accepted"], true);
    assert_eq!(core.state(), AgentLinkState::Connecting);
    agent.prove(&new(), answer["id"].as_str().unwrap()).await;
    sleep(SOON).await;
    assert_eq!(core.disk.tokens(), both, "not settled by its own proof");
    agent.agent_hello().await;
    core.until(AgentLinkState::Online).await;
    core.until_on_disk(Some(new()), None).await;
}

#[tokio::test(start_paused = true)]
async fn a_pending_token_outlives_a_lost_hello_and_a_restart() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.answer(&offer, true).unwrap();
    let answer = agent.next().await;
    agent.prove(&new(), answer["id"].as_str().unwrap()).await;
    // The agent may have stored it now. Its hello never comes.
    about(agent.closed().await, 10);
    core.until(AgentLinkState::Offline).await;

    // Power is lost here: a new core, from what is on the disk.
    let mut core = Core::start(core.disk.clone(), true);
    let _trusted = core.trusted(&new()).await;
    core.until(AgentLinkState::Online).await;
    core.until_on_disk(Some(new()), None).await;
}

#[tokio::test(start_paused = true)]
async fn only_the_four_cases_drop_a_pending_token() {
    for (case, drops) in [
        ("not_paired", true),
        ("offer", true),
        ("fits neither", true),
        ("trusted with the stored one", true),
        ("pairing_failed", false),
        ("unavailable", false),
        ("unauthorized", false),
        ("pairing_busy", false),
        ("closed", false),
        ("silent", false),
        ("junk", false),
    ] {
        let mut core = Core::start(holding(Some(old()), Some(new())), true);
        let mut agent = core.greeted().await;
        let hello = agent.hello.clone();
        match case {
            "offer" => {
                agent.offer(&other()).await;
                core.prompt().await;
            }
            "fits neither" => {
                agent.challenge(&other(), &hello).await;
                agent.closed().await;
            }
            "trusted with the stored one" => {
                agent.trust(&old()).await;
                core.until(AgentLinkState::Online).await;
                core.until_on_disk(Some(old()), None).await;
            }
            "closed" => {}
            "silent" => about(agent.closed().await, 5),
            "junk" => agent.text("what?".to_owned()).await,
            code => agent.error(code).await,
        }
        drop(agent);
        // The next link shows what is left: a core that still holds the
        // pending token proves it.
        let mut agent = core.greeted().await;
        let hello = agent.hello.clone();
        if drops {
            core.until_on_disk(Some(old()), None).await;
            agent.challenge(&new(), &hello).await;
            agent.closed().await;
            core.until(PAIRED_ELSEWHERE).await;
        } else {
            agent.trust(&new()).await;
            core.until(AgentLinkState::Online).await;
            core.until_on_disk(Some(new()), None).await;
        }
    }
}

#[tokio::test(start_paused = true)]
async fn every_error_code_is_shown_as_protocol_md_says() {
    for (code, shown) in [
        ("not_paired", NOT_PAIRED),
        ("pairing_declined", NOT_PAIRED),
        ("pairing_failed", PAIRING_FAILED),
        ("unavailable", UNAVAILABLE),
        ("pairing_busy", AgentLinkState::Offline),
        ("unauthorized", AgentLinkState::Offline),
        ("hello_required", AgentLinkState::Offline),
        ("bad_hello", AgentLinkState::Offline),
        ("bad_frame", AgentLinkState::Offline),
        ("bad_payload", AgentLinkState::Offline),
        ("a code of tomorrow", AgentLinkState::Offline),
    ] {
        let mut core = Core::start(holding(Some(old()), None), true);
        let mut agent = core.greeted().await;
        agent.error(code).await;
        agent.closed().await;
        core.until(shown).await;
        let before = Instant::now();
        core.greeted().await;
        about(before.elapsed(), 1);
        assert_eq!(core.disk.tokens().stored, Some(old()), "{code}");
    }
}

#[tokio::test(start_paused = true)]
async fn a_failed_pairing_stays_on_the_screen_through_not_paired() {
    let mut core = Core::start(FakeDisk::default(), true);
    core.greeted().await.error("pairing_failed").await;
    core.until(PAIRING_FAILED).await;
    core.greeted().await.error("not_paired").await;
    let agent = core.greeted().await;
    assert_eq!(core.state(), PAIRING_FAILED);
    drop(agent);
    core.until(AgentLinkState::Offline).await;
    core.greeted().await.error("not_paired").await;
    core.until(NOT_PAIRED).await;
}

#[tokio::test(start_paused = true)]
async fn a_press_after_the_prompt_is_gone_accepts_nothing() {
    let mut core = Core::start(FakeDisk::default(), true);
    // The link closes, or `unpair` ends the offer.
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let first = core.prompt().await;
    agent.error("not_paired").await;
    core.until(NOT_PAIRED).await;
    assert_eq!(core.answer(&first, true), Err("that prompt is over"));
    let mut agent = core.greeted().await;
    agent.offer(&other()).await;
    let second = core.prompt().await;
    assert_ne!(first, second);
    // The press for the first prompt does not accept the second.
    assert_eq!(core.answer(&first, true), Err("that prompt is over"));
    sleep(SOON).await;
    assert_eq!(
        core.state(),
        AgentLinkState::Pairing {
            offer: second,
            replaces: false
        }
    );
    drop(agent);
    core.until(AgentLinkState::Offline).await;
    assert_eq!(core.disk.text(), "");
}

#[tokio::test(start_paused = true)]
async fn each_wait_for_the_agent_ends() {
    // The connect, and the upgrade after it.
    let mut core = Core::start(FakeDisk::default(), true);
    core.hangs.store(true, Ordering::SeqCst);
    let before = Instant::now();
    core.until(AgentLinkState::Connecting).await;
    sleep(Duration::from_millis(4_900)).await;
    assert_eq!(core.state(), AgentLinkState::Connecting);
    sleep(2 * SOON).await;
    assert_eq!(core.state(), AgentLinkState::Offline);
    about(before.elapsed(), 5);
    core.hangs.store(false, Ordering::SeqCst);
    let mut stream = core.ends.recv().await.unwrap();
    let before = Instant::now();
    let mut request = Vec::new();
    let _ = stream.read_to_end(&mut request).await;
    about(before.elapsed(), 5);

    // The answer to hello.
    about(core.greeted().await.closed().await, 5);

    // The challenge after an accepted offer.
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.answer(&offer, true).unwrap();
    agent.next().await;
    about(agent.closed().await, 5);

    // The hello after the proof.
    let mut agent = core.greeted().await;
    let hello = agent.hello.clone();
    agent.prove(&new(), &hello).await;
    about(agent.closed().await, 10);
}

#[tokio::test(start_paused = true)]
async fn a_frame_out_of_turn_before_trust_closes_the_link_without_a_word() {
    let nonce = "a9".repeat(32);
    let challenge = json!({"nonce": nonce, "proof": nonce});
    let offer = json!({"rig": "desktop", "token": nonce});
    let from_agent = |kind: &str, re: &str, payload: &Value| {
        json!({"v": 0, "type": kind, "id": "x", "re": re, "ts": 1,
               "from": "agent:desktop", "payload": payload})
    };
    for frame in [
        json!("not a frame"),
        json!({"v": 1}),
        from_agent("media.state", "c1", &json!({})),
        from_agent("time.now", "c1", &json!({"time_ms": NOW_MS})),
        from_agent("a.type.of.tomorrow", "c1", &json!({})),
        from_agent("auth.challenge", "another", &challenge),
        from_agent("pair.offer", "another", &offer),
        json!({"v": 0, "type": "pair.offer", "id": "x", "re": "c1", "ts": 1,
               "from": "device", "payload": offer}),
    ] {
        let mut core = Core::start(holding(Some(old()), None), true);
        let mut agent = core.greeted().await;
        assert_eq!(agent.hello, "c1");
        agent.text(frame.to_string()).await;
        assert!(agent.closed().await < SOON, "{frame}");
        core.until(AgentLinkState::Offline).await;
        assert_eq!(core.clock.time_of_day(), None, "no time from it: {frame}");
    }
    // Nor does a time that comes between the proof and the hello count.
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    let hello = agent.hello.clone();
    agent.prove(&old(), &hello).await;
    agent
        .send("time.now", Some(&hello), json!({"time_ms": NOW_MS}))
        .await;
    assert!(agent.closed().await < SOON);
    core.until(AgentLinkState::Offline).await;
    assert_eq!(core.clock.time_of_day(), None);
    // Also while the person is asked.
    let mut core = Core::start(FakeDisk::default(), true);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    core.prompt().await;
    agent.offer(&other()).await;
    assert!(agent.closed().await < SOON);
    core.until(AgentLinkState::Offline).await;
}

#[tokio::test(start_paused = true)]
async fn a_time_from_a_trusted_agent_sets_the_clock_and_reaches_the_uis() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut watch = core.hub.watch();
    let mut agent = core.greeted().await;
    agent.trust(&old()).await;
    core.until(AgentLinkState::Online).await;
    // What the UIs were sent so far: the time of the hello, then `online`.
    let time: Value = serde_json::from_str(&watch.try_recv().unwrap()).unwrap();
    assert_eq!(time["type"], "time.now");
    assert_eq!(
        time["payload"],
        json!({"time_ms": NOW_MS, "utc_offset_min": -480})
    );
    assert!(watch.try_recv().unwrap().contains("\"online\""));

    // A minute later the PC's offset has changed, and then it cannot tell.
    let later = NOW_MS + 60_000;
    for (payload, offset) in [
        (json!({"time_ms": later, "utc_offset_min": -420}), -420),
        (json!({"time_ms": later + 60_000}), -420),
    ] {
        agent.send("time.now", None, payload.clone()).await;
        let told = async {
            loop {
                match watch.try_recv() {
                    Ok(frame) => return frame,
                    Err(_) => sleep(Duration::from_millis(1)).await,
                }
            }
        };
        let told = timeout(SOON, told).await.expect("the UIs are told");
        let told: Value = serde_json::from_str(&told).unwrap();
        assert_eq!(told["type"], "time.now");
        assert_eq!(told["from"], "device");
        assert_eq!(told["payload"]["time_ms"], payload["time_ms"]);
        assert_eq!(told["payload"]["utc_offset_min"], offset);
        assert!(told["payload"].get("rough").is_none(), "{told}");
        let now = core.clock.time_of_day().expect("set");
        assert_eq!(json!(now.unix_ms), payload["time_ms"]);
        assert_eq!((now.utc_offset_min, now.rough), (Some(offset), false));
    }

    // An agent never sends a rough time. One that does sets nothing.
    let before = core.clock.unix_ms();
    let rough = json!({"time_ms": 5, "utc_offset_min": 0, "rough": true});
    agent.send("time.now", None, rough).await;
    sleep(SOON).await;
    assert_eq!(core.clock.unix_ms(), before);
    assert_eq!(core.clock.utc_offset_min(), Some(-420));
    assert!(watch.try_recv().is_err(), "and the UIs hear nothing");
    assert_eq!(core.state(), AgentLinkState::Online, "the link stays");
}

#[tokio::test(start_paused = true)]
async fn a_trusted_link_lives_on_pings_and_dies_of_silence() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    agent.trust(&old()).await;
    core.until(AgentLinkState::Online).await;
    for _ in 0..10 {
        sleep(Duration::from_secs(40)).await;
        let ping = Message::Ping(b"x".to_vec().into());
        agent.socket.send(ping).await.unwrap();
        let pong = agent.socket.next().await.unwrap().unwrap();
        assert!(matches!(pong, Message::Pong(_)), "{pong:?}");
    }
    assert_eq!(core.state(), AgentLinkState::Online);
    about(agent.closed().await, 45);
    core.until(AgentLinkState::Offline).await;
}

#[tokio::test(start_paused = true)]
async fn after_trust_a_bad_frame_is_answered_and_an_unknown_one_ignored() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    agent.trust(&old()).await;
    agent.send("a.type.of.tomorrow", None, json!({})).await;
    agent.agent_hello().await;
    let id = agent.send("media.state", None, json!({})).await;
    let answer = agent.next().await;
    assert_eq!(answer["payload"]["code"], "bad_payload");
    assert_eq!(answer["re"], id.as_str());
    assert_eq!(answer["payload"]["re"], id.as_str());
    // An id is not repeated when it is long, and a binary frame has none.
    let long = json!({"v": 1, "id": "x".repeat(MAX_ID_ECHO + 1)});
    agent.text(long.to_string()).await;
    let binary = Message::Binary(vec![0; 8].into());
    agent.socket.send(binary).await.unwrap();
    for _ in 0..2 {
        let answer = agent.next().await;
        assert_eq!(answer["payload"]["code"], "bad_frame");
        assert!(answer.get("re").is_none() && answer["payload"].get("re").is_none());
    }
    assert_eq!(core.state(), AgentLinkState::Online);
    // One that is too large ends the link.
    let _ = agent
        .socket
        .send(Message::text("x".repeat(MAX_FRAME_BYTES + 1)))
        .await;
    agent.closed().await;
    core.until(AgentLinkState::Offline).await;
}

#[tokio::test(start_paused = true)]
async fn a_press_that_cannot_be_written_down_is_not_sent() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.disk.0.write_fails.store(true, Ordering::SeqCst);
    core.answer(&offer, true).unwrap();
    agent.closed().await;
    core.until(DEVICE_STORAGE).await;
    // The token was not taken: the core does not prove it. What it held works.
    core.disk.0.write_fails.store(false, Ordering::SeqCst);
    let mut agent = core.greeted().await;
    let hello = agent.hello.clone();
    agent.challenge(&new(), &hello).await;
    agent.closed().await;
    let _trusted = core.trusted(&old()).await;
    core.until(AgentLinkState::Online).await;
    core.until_on_disk(Some(old()), None).await;
}

/// Tokio's paused time stands still while the disk's thread is busy, so this
/// test moves it by hand.
#[tokio::test(start_paused = true)]
async fn a_disk_that_hangs_holds_up_neither_the_socket_nor_the_link() {
    let mut core = Core::start(holding(Some(old()), None), true);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.disk.0.hangs.store(true, Ordering::SeqCst);
    core.answer(&offer, true).unwrap();
    let ping = Message::Ping(b"x".to_vec().into());
    agent.socket.send(ping).await.unwrap();
    let pong = agent.socket.next().await.unwrap().unwrap();
    assert!(matches!(pong, Message::Pong(_)), "read while it writes");
    advance(DISK_WAIT + SOON).await;
    assert_eq!(agent.closed().await, Duration::ZERO, "and no answer");
    assert_eq!(core.state(), DEVICE_STORAGE);

    // The next try gives the disk its time and then goes on without it.
    advance(BACKOFF_FIRST + SOON).await;
    for _ in 0..100 {
        tokio::task::yield_now().await;
    }
    assert_eq!(core.dialled.lock().unwrap().len(), 1);
    advance(DISK_WAIT + SOON).await;
    let mut agent = core.greeted().await;
    agent.trust(&old()).await;
    while core.state() != AgentLinkState::Online {
        tokio::task::yield_now().await;
    }
    // The write that hung is done after all, and then put right: the agent
    // never heard of that token.
    core.disk.0.hangs.store(false, Ordering::SeqCst);
    core.until_on_disk(Some(old()), None).await;
}

#[tokio::test(start_paused = true)]
async fn a_link_that_ends_while_its_token_is_written_is_noticed() {
    let mut core = Core::start(FakeDisk::default(), true);
    let mut agent = core.greeted().await;
    agent.offer(&new()).await;
    let offer = core.prompt().await;
    core.disk.0.hangs.store(true, Ordering::SeqCst);
    core.answer(&offer, true).unwrap();
    while core.state() != AgentLinkState::Connecting {
        tokio::task::yield_now().await;
    }
    drop(agent);
    while core.state() != AgentLinkState::Offline {
        tokio::task::yield_now().await;
    }
    core.disk.0.hangs.store(false, Ordering::SeqCst);
    let mut agent = core.greeted().await;
    core.until_on_disk(None, None).await;
    let hello = agent.hello.clone();
    agent.challenge(&new(), &hello).await;
    agent.closed().await;
}

#[tokio::test(start_paused = true)]
async fn a_settled_token_that_was_not_written_is_written_before_the_next_link() {
    let mut core = Core::start(holding(Some(old()), Some(new())), true);
    core.disk.0.write_fails.store(true, Ordering::SeqCst);
    let mut agent = core.greeted().await;
    agent.trust(&new()).await;
    core.until(AgentLinkState::Online).await;
    sleep(SOON).await;
    assert_eq!(core.disk.tokens().pending, Some(new()), "still as it was");
    core.disk.0.write_fails.store(false, Ordering::SeqCst);
    drop(agent);
    let mut agent = core.greeted().await;
    let settled = holding(Some(new()), None).tokens();
    assert_eq!(core.disk.tokens(), settled);
    agent.trust(&new()).await;
    core.until(AgentLinkState::Online).await;
}

#[tokio::test(start_paused = true)]
async fn a_token_file_that_cannot_be_read_is_not_an_unpaired_core() {
    let disk = holding(Some(old()), None);
    disk.0.read_fails.store(true, Ordering::SeqCst);
    let mut core = Core::start(disk, true);
    core.until(DEVICE_STORAGE).await;
    let mut watch = core.hub.watch();
    sleep(Duration::from_secs(20)).await;
    assert!(core.dialled.lock().unwrap().is_empty(), "it does not guess");
    assert!(watch.try_recv().is_err(), "and the screen does not flicker");
    core.disk.0.read_fails.store(false, Ordering::SeqCst);
    let _trusted = core.trusted(&old()).await;
    core.until(AgentLinkState::Online).await;
}

#[tokio::test(start_paused = true)]
async fn the_log_says_a_thing_once_and_not_without_end() {
    let mut log = Log::new("desktop");
    assert!(log.is_new("off".to_owned()));
    assert!(!log.is_new("off".to_owned()), "the same again");
    let mut said = 1;
    for number in 0..1_000 {
        said += u32::from(log.is_new(format!("line {number}")));
    }
    assert_eq!(said, LINES_PER_MINUTE);
    advance(Duration::from_secs(61)).await;
    assert!(log.is_new("later".to_owned()));
}
