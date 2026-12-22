//! The core through the only door the UI has: its WebSocket. A server starts on
//! a port the operating system picks, a real client connects to it, and the test
//! reads the frames the screen would read. The clock is fake, so nothing here
//! waits for a minute of anything.

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt as _, AsyncWriteExt as _};
use tokio::net::TcpListener;
use tokio::task::JoinHandle;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

use sidething_device_core::clock::{FakeClock, SystemClock};
use sidething_device_core::hub::Hub;
use sidething_device_core::pomodoro::{Block, BlockPhase, Pomodoro};

/// How long a frame is allowed to take to arrive. A right answer that comes late
/// is still a bug.
const WAIT: Duration = Duration::from_secs(2);

/// How long to wait for nothing. A frame that was not sent would have arrived
/// straight away, so this only has to outpace the local machine.
const SILENCE: Duration = Duration::from_millis(400);

/// The three blocks of `config/example.toml`, in minutes. Every number below is
/// one of these.
fn blocks() -> Vec<Block> {
    vec![
        Block {
            phase: BlockPhase::Work,
            minutes: 50,
        },
        Block {
            phase: BlockPhase::Break,
            minutes: 10,
        },
        Block {
            phase: BlockPhase::Work,
            minutes: 50,
        },
    ]
}

/// The screen the core serves, from the crate out. The test serves the real
/// files, because "it serves the UI" is one of the things being checked.
fn ui_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui")
}

/// A core running for one test: the port it is on, the hub behind it, and the
/// clock this test moves.
struct Core {
    addr: SocketAddr,
    hub: Arc<Hub>,
    clock: FakeClock,
    server: JoinHandle<()>,
}

impl Core {
    /// Start the real server, with a fake clock behind it and nothing ticking.
    /// Each test moves the time and calls [`Core::tick`] itself, which is what
    /// the tick loop does on the device.
    async fn start() -> Self {
        let clock = FakeClock::new();
        let pomodoro = Pomodoro::new(blocks(), &clock).expect("three blocks");
        // A clone of a fake clock reads the same time, so the test keeps one.
        let hub = Hub::with_clock(pomodoro, Arc::new(clock.clone()));
        let (addr, server) = serve(hub.clone()).await;
        Self {
            addr,
            hub,
            clock,
            server,
        }
    }

    /// Move the time, then let the timer feel it, exactly once.
    fn tick(&self, minutes: u64) {
        self.clock.advance(minutes * 60 * 1_000);
        self.hub.tick();
    }

    async fn connect(&self) -> Client {
        Client::open(self.addr).await
    }
}

impl Drop for Core {
    fn drop(&mut self) {
        // Leave no server behind: a port left listening turns the next test into
        // a mystery.
        self.server.abort();
    }
}

/// Bind a free port and serve the hub on it.
async fn serve(hub: Arc<Hub>) -> (SocketAddr, JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let addr = listener.local_addr().expect("the port we were given");
    let server = tokio::spawn(async move {
        axum::serve(listener, hub.router(ui_dir()))
            .await
            .expect("the server ran");
    });
    (addr, server)
}

/// One browser's connection. `first` is the frame the core pushes the moment you
/// arrive, which is what the screen draws before anyone presses anything.
struct Client {
    socket: WebSocketStream<MaybeTlsStream<TcpStream>>,
    first: Value,
    sent: u32,
}

type TcpStream = tokio::net::TcpStream;

impl Client {
    async fn open(addr: SocketAddr) -> Self {
        let (socket, _response) = connect_async(format!("ws://{addr}/ws"))
            .await
            .expect("the socket opened");
        let mut client = Self {
            socket,
            first: Value::Null,
            sent: 0,
        };
        client.first = client.next().await;
        client
    }

    async fn text(&mut self, text: String) {
        self.socket
            .send(Message::text(text))
            .await
            .expect("the frame went out");
    }

    /// Send a frame the way the screen does: our own id, `from: "ui"`.
    async fn send(&mut self, frame: Value) {
        self.text(frame.to_string()).await;
    }

    /// The next frame, or a failure that says what arrived instead.
    async fn next(&mut self) -> Value {
        let frame = timeout(WAIT, self.socket.next())
            .await
            .expect("a frame arrived in time")
            .expect("the socket was still open")
            .expect("the frame was readable");
        match frame {
            Message::Text(text) => serde_json::from_str(text.as_str()).expect("a frame is JSON"),
            other => panic!("expected a text frame, got {other:?}"),
        }
    }

    /// Nothing is coming.
    async fn expect_silence(&mut self) {
        match timeout(SILENCE, self.socket.next()).await {
            Err(_quiet) => {}
            Ok(Some(Ok(frame))) => panic!("nothing should have arrived, but this did: {frame}"),
            Ok(other) => panic!("the link closed or broke when it should not have: {other:?}"),
        }
    }

    /// The link is over, however it ended.
    async fn expect_close(&mut self) {
        match timeout(WAIT, self.socket.next()).await {
            Err(_still_open) => {
                panic!("that frame was over the limit: the link should have ended")
            }
            Ok(None) | Ok(Some(Err(_))) | Ok(Some(Ok(Message::Close(_)))) => {}
            Ok(Some(Ok(frame))) => panic!("expected the link to end, got {frame}"),
        }
    }

    /// Press one of the buttons and return the state that comes back.
    async fn command(&mut self, command: &str) -> Value {
        self.sent += 1;
        let id = format!("ui{}", self.sent);
        self.send(json!({
            "v": 0,
            "type": "pomodoro.command",
            "id": id,
            "ts": 1,
            "from": "ui",
            "payload": { "command": command },
        }))
        .await;
        let frame = self.next().await;
        assert_eq!(frame["type"], "pomodoro.state", "after {command}: {frame}");
        assert_eq!(frame["from"], "device", "who answered: {frame}");
        assert!(frame.get("re").is_none(), "state is not a reply: {frame}");
        assert_ne!(frame["id"], id.as_str(), "the frame has its own id");
        frame["payload"].clone()
    }

    /// What the browser sends when the user turns the wheel, from the interim
    /// rule in `device/core/SPEC.md`.
    async fn input_event(&mut self) {
        self.send(json!({
            "v": 0,
            "type": "input.event",
            "id": "ui-input",
            "ts": 1,
            "from": "ui",
            "payload": { "control": "dial", "action": "turn", "delta": -3 },
        }))
        .await;
    }
}

/// `remaining_s` as minutes, so an assertion reads like the config file.
fn minutes_left(state: &Value) -> u64 {
    state["remaining_s"].as_u64().expect("remaining_s") / 60
}

#[tokio::test]
async fn connecting_tells_the_screen_where_the_timer_is() {
    let core = Core::start().await;
    let browser = core.connect().await;
    let first = &browser.first;
    assert_eq!(first["type"], "pomodoro.state");
    assert_eq!(first["from"], "device");
    assert_eq!(first["payload"]["phase"], "idle", "nobody has started it");
    assert_eq!(first["payload"]["block_index"], 0);
    assert_eq!(first["payload"]["blocks_total"], 3);
    assert_eq!(first["payload"]["remaining_s"], 50 * 60);
    assert!(
        first["payload"].get("block_done").is_none(),
        "nothing ended"
    );
    assert!(
        first.get("re").is_none(),
        "nobody asked, so nothing is answered"
    );
}

#[tokio::test]
async fn start_pause_reset_and_skip_come_back_as_the_right_state() {
    let core = Core::start().await;
    let mut browser = core.connect().await;

    let started = browser.command("start").await;
    assert_eq!(started["phase"], "work");
    assert_eq!(started["block_index"], 0);
    assert_eq!(started["blocks_total"], 3);
    assert_eq!(minutes_left(&started), 50);
    assert!(started.get("block_done").is_none(), "nothing ended");

    let paused = browser.command("pause").await;
    assert_eq!(paused["phase"], "work", "still the block you were on");
    assert_eq!(minutes_left(&paused), 50, "and none of it gone");

    let reset = browser.command("reset").await;
    assert_eq!(reset["phase"], "idle", "back to before the start");
    assert_eq!(reset["block_index"], 0);
    assert_eq!(minutes_left(&reset), 50);

    browser.command("start").await;
    let skipped = browser.command("skip").await;
    assert_eq!(skipped["phase"], "break");
    assert_eq!(skipped["block_index"], 1);
    assert_eq!(
        minutes_left(&skipped),
        10,
        "a whole break, not the rest of a work block"
    );
    assert!(skipped.get("block_done").is_none(), "you left by choice");
}

#[tokio::test]
async fn a_block_that_ends_asks_to_be_seen_until_input() {
    let core = Core::start().await;
    let mut browser = core.connect().await;
    browser.command("start").await;

    core.tick(50);
    let ended = browser.next().await;
    assert_eq!(ended["type"], "pomodoro.state");
    assert_eq!(ended["payload"]["phase"], "break");
    assert_eq!(ended["payload"]["block_index"], 1);
    assert_eq!(ended["payload"]["block_done"], true, "the screen goes full");
    assert!(
        ended.get("re").is_none(),
        "the device spoke on its own, so this answers nobody: {ended}"
    );

    // The notice waits for someone: time passes, the break counts down, the
    // screen stays up.
    core.tick(4);
    let still = browser.next().await;
    assert_eq!(still["payload"]["block_done"], true);
    assert_eq!(minutes_left(&still["payload"]), 6);

    // Any input says "I saw it".
    browser.input_event().await;
    let cleared = browser.next().await;
    assert_eq!(cleared["payload"]["phase"], "break", "still resting");
    assert_eq!(
        minutes_left(&cleared["payload"]),
        6,
        "still the same minute"
    );
    assert!(
        cleared["payload"].get("block_done").is_none(),
        "gone, and not sent as false: {cleared}"
    );

    // It does not come back on the next tick.
    core.tick(1);
    let after = browser.next().await;
    assert!(after["payload"].get("block_done").is_none());
}

#[tokio::test]
async fn the_last_block_finishes_the_day_and_still_asks() {
    let core = Core::start().await;
    let mut browser = core.connect().await;
    browser.command("start").await;

    core.tick(50);
    core.tick(10);
    core.tick(50);
    assert_eq!(browser.next().await["payload"]["block_index"], 1);
    assert_eq!(browser.next().await["payload"]["block_index"], 2);
    let over = browser.next().await;
    assert_eq!(over["payload"]["phase"], "idle");
    assert_eq!(over["payload"]["block_index"], 3, "past the last block");
    assert_eq!(over["payload"]["remaining_s"], 0);
    assert_eq!(
        over["payload"]["block_done"], true,
        "the last block ended by itself too"
    );

    // A day that is over does not keep sending frames.
    core.tick(30);
    browser.expect_silence().await;
}

#[tokio::test]
async fn a_command_clears_the_notice_and_time_before_it_counts() {
    let core = Core::start().await;
    let mut browser = core.connect().await;
    browser.command("start").await;
    core.tick(50);
    assert_eq!(browser.next().await["payload"]["block_done"], true);

    // Three minutes pass with no tick, then a pause: the pause itself settles
    // the time, and pressing it is input.
    core.clock.advance(3 * 60 * 1_000);
    let paused = browser.command("pause").await;
    assert_eq!(paused["phase"], "break");
    assert_eq!(minutes_left(&paused), 7);
    assert!(paused.get("block_done").is_none(), "a command is input");
}

#[tokio::test]
async fn start_after_the_last_block_begins_the_session_again() {
    let core = Core::start().await;
    let mut browser = core.connect().await;
    browser.command("start").await;
    core.tick(110);
    assert_eq!(browser.next().await["payload"]["phase"], "idle");

    let again = browser.command("start").await;
    assert_eq!(again["phase"], "work");
    assert_eq!(again["block_index"], 0);
    assert_eq!(minutes_left(&again), 50);
    assert!(again.get("block_done").is_none());
}

#[tokio::test]
async fn the_hello_the_ui_sends_is_taken_without_an_answer() {
    let core = Core::start().await;
    let mut browser = core.connect().await;
    // The frame `device/ui/app.js` sends when its socket opens.
    browser
        .send(json!({
            "v": 0,
            "type": "hello",
            "id": "1a2b3c4d",
            "ts": 1,
            "from": "ui",
            "payload": { "role": "ui", "version": "0" },
        }))
        .await;
    browser.expect_silence().await;
}

#[tokio::test]
async fn a_second_screen_sees_another_one_start_the_timer() {
    let core = Core::start().await;
    let mut one = core.connect().await;
    let mut two = core.connect().await;

    let answer = one.command("start").await;
    assert_eq!(answer["phase"], "work");

    // The other browser was asked for nothing and still finds out.
    let told = two.next().await;
    assert_eq!(told["type"], "pomodoro.state");
    assert_eq!(told["payload"]["phase"], "work");
    assert!(told.get("re").is_none(), "state is not a reply: {told}");

    // And neither of them got that frame twice.
    core.tick(1);
    for browser in [&mut one, &mut two] {
        let next = browser.next().await;
        assert_eq!(next["payload"]["block_index"], 0);
        assert_eq!(minutes_left(&next["payload"]), 49);
    }
}

#[tokio::test]
async fn a_frame_that_is_not_valid_gets_one_error_back() {
    let core = Core::start().await;
    let mut browser = core.connect().await;

    // Not a frame at all: no version, no id, no payload.
    browser.text(json!({"type": "device"}).to_string()).await;
    let bad = browser.next().await;
    assert_eq!(bad["type"], "error");
    assert_eq!(bad["payload"]["code"], "bad_frame");
    assert!(
        bad["payload"]["message"]
            .as_str()
            .is_some_and(|text| !text.is_empty()),
        "it says what is wrong: {bad}"
    );
    assert!(bad.get("re").is_none(), "there was no id to answer");
    browser.expect_silence().await;

    // A real frame with a command that does not exist: the payload is the
    // problem, and the id is there to answer.
    browser
        .send(json!({
            "v": 0,
            "type": "pomodoro.command",
            "id": "ui77",
            "ts": 1,
            "from": "ui",
            "payload": { "command": "explode" },
        }))
        .await;
    let bad = browser.next().await;
    assert_eq!(bad["type"], "error");
    assert_eq!(bad["payload"]["code"], "bad_payload");
    assert_eq!(bad["re"], "ui77");
    browser.expect_silence().await;

    // The link survived both of them.
    assert_eq!(browser.command("start").await["phase"], "work");
}

#[tokio::test]
async fn a_message_this_build_does_not_take_is_ignored() {
    let core = Core::start().await;
    let mut browser = core.connect().await;

    browser
        .send(json!({
            "v": 0,
            "type": "media.command",
            "id": "ui9",
            "ts": 1,
            "from": "ui",
            "payload": { "source": "pc", "command": "play_pause" },
        }))
        .await;
    browser.expect_silence().await;
    assert_eq!(
        browser.command("start").await["phase"],
        "work",
        "still working after being ignored"
    );
}

#[tokio::test]
async fn the_screen_is_served_next_to_the_socket() {
    let core = Core::start().await;

    let (head, body) = get(core.addr, "/").await;
    assert!(head.starts_with("HTTP/1.1 200"), "{head}");
    assert!(body.contains("Side Thing"), "the page itself: {body}");

    let (head, body) = get(core.addr, "/app.js").await;
    assert!(head.starts_with("HTTP/1.1 200"), "{head}");
    assert!(body.contains("pomodoro.command"), "the script itself");

    let (head, _body) = get(core.addr, "/nothing-here").await;
    assert!(head.contains("404"), "{head}");
}

/// One plain HTTP request, without pulling an HTTP client in for a test.
async fn get(addr: SocketAddr, path: &str) -> (String, String) {
    let mut stream = TcpStream::connect(addr).await.expect("the server is up");
    let request = format!("GET {path} HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n");
    stream
        .write_all(request.as_bytes())
        .await
        .expect("the request went out");
    stream.flush().await.expect("and was sent");
    let mut got = String::new();
    timeout(WAIT, stream.read_to_string(&mut got))
        .await
        .expect("a fast answer")
        .expect("the answer was readable text");
    let (head, body) = got.split_once("\r\n\r\n").unwrap_or((got.as_str(), ""));
    (head.to_string(), body.to_string())
}

#[tokio::test]
async fn the_timer_moves_on_its_own_once_the_tick_loop_is_running() {
    // The one test with the real clock: it asks whether the loop the binary
    // starts does anything at all, so it has to wait for a real second.
    let clock = SystemClock::new();
    let pomodoro = Pomodoro::new(blocks(), &clock).expect("three blocks");
    let hub = Hub::with_clock(pomodoro, Arc::new(clock));
    let ticker = {
        let hub = Arc::clone(&hub);
        tokio::spawn(async move { hub.run_ticks().await })
    };
    let (addr, server) = serve(hub).await;

    let mut browser = Client::open(addr).await;
    assert_eq!(browser.command("start").await["phase"], "work");
    assert_eq!(
        minutes_left(&browser.first["payload"]),
        50,
        "the screen starts at fifty minutes"
    );

    // Nothing here ticks the timer.
    tokio::time::sleep(Duration::from_millis(1_500)).await;
    let moved = browser.next().await;
    let left = moved["payload"]["remaining_s"]
        .as_u64()
        .expect("remaining_s");
    assert!(
        (2_997..3_000).contains(&left),
        "a second or two of fifty minutes gone, not {left} left: {moved}"
    );

    ticker.abort();
    server.abort();
}

#[tokio::test]
async fn a_frame_over_the_limit_ends_that_link_and_nothing_else() {
    let core = Core::start().await;
    let mut browser = core.connect().await;

    // Well past MAX_FRAME_BYTES, and not one of ours. The size check happens
    // before any of our code sees the frame, so the only honest answer is to
    // drop that one link; the hub and every other screen are untouched.
    let junk = "x".repeat(64 * 1024);
    browser.text(json!({ "junk": junk }).to_string()).await;
    browser.expect_close().await;

    let mut fresh = core.connect().await;
    assert_eq!(
        fresh.command("start").await["phase"],
        "work",
        "the hub is still the hub"
    );
}

/// The clock the hub counts on is the one it was given, not a global one. Two
/// hubs, two clocks, no shared anything.
#[tokio::test]
async fn two_cores_do_not_share_a_clock() {
    let one = Core::start().await;
    let two = Core::start().await;
    let mut first = one.connect().await;
    let mut second = two.connect().await;

    first.command("start").await;
    one.tick(20);
    second.command("start").await;
    two.tick(1);

    assert_eq!(minutes_left(&first.next().await["payload"]), 30);
    assert_eq!(minutes_left(&second.next().await["payload"]), 49);
    assert_eq!(
        one.clock.now_ms(),
        20 * 60 * 1_000,
        "the first core's clock only ever moved twenty minutes"
    );
    assert_eq!(two.clock.now_ms(), 60 * 1_000);
}
