//! The protocol WebSocket: one address, one path, and nothing read from a link
//! until it has proved it holds the shared token. The rules are in the "Auth
//! and pairing" part of `protocol/PROTOCOL.md`.
//!
//! The token is never written to the log. It lives in [`Token`], which does not
//! show itself, and no line here is built from one. A peer that is not trusted
//! yet is told a fixed text; the details go to the log only.

use crate::clock::Clock;
use futures_util::future::{select, Either};
use futures_util::{SinkExt, StreamExt};
use sidething_protocol::{
    proof, AuthChallengePayload, DecodeError, Envelope, ErrorPayload, HelloPayload, Nonce,
    PairOfferPayload, Payload, Prover, Source, Token,
};
use std::collections::VecDeque;
use std::convert::Infallible;
use std::io;
use std::net::{IpAddr, SocketAddr};
use std::pin::pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tokio::net::{TcpListener, TcpSocket, TcpStream};
use tokio::sync::Notify;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::StatusCode;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::protocol::{CloseFrame, WebSocketConfig};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{accept_hdr_async_with_config, WebSocketStream};

/// The only path that is served.
pub const PATH: &str = "/ws";

/// The largest frame a link may send. Protocol frames are far smaller.
pub const MAX_FRAME_BYTES: usize = 64 * 1024;

/// Links that have not proved the token yet. One more closes the oldest, so
/// holding these open keeps nobody out.
pub const MAX_UNTRUSTED: usize = 3;

/// Links that have proved the token. One device core connects; the second
/// place is for its new link while the old one is not known to be dead yet.
/// One more replaces the oldest.
pub const MAX_TRUSTED: usize = 2;

/// What the agent's `hello` gives as its role, and what a core's must give.
const ROLE: &str = "agent";
const CORE_ROLE: &str = "core";

/// The token and the pairing switch, kept outside the server: in the config
/// file when the agent runs, in memory in the tests. Every call may touch a
/// disk, so the server makes them off its own thread.
pub trait Store: Send + Sync + 'static {
    /// The token of the paired device, read again for every new link, so that
    /// taking it out of the config unpairs without a restart.
    fn token(&self) -> io::Result<Option<Token>>;
    /// Keep the token of a device that has just paired.
    fn keep(&self, token: &Token) -> io::Result<()>;
    /// Whether the person at the PC has opened pairing and it is still open.
    fn pairing_open(&self, now_ms: u64) -> bool;
    /// Pairing is done, or was declined: close it again.
    fn close_pairing(&self);
}

/// One line for the agent's log.
pub type Log = Arc<dyn Fn(&str) + Send + Sync>;

/// How long a link may take over each step before it is closed.
#[derive(Debug, Clone, Copy)]
pub struct Waits {
    /// The HTTP upgrade.
    pub handshake: Duration,
    /// Each frame of a link that is not trusted yet.
    pub hello: Duration,
    /// The answer to a pairing offer, which waits for a person. An accepted
    /// token that was not proved yet is dropped this long after the offer.
    pub pairing: Duration,
    /// Silence on a trusted link before a ping, and again before it is closed.
    pub ping: Duration,
}

impl Default for Waits {
    fn default() -> Waits {
        Waits {
            handshake: Duration::from_secs(3),
            hello: Duration::from_secs(3),
            pairing: Duration::from_secs(120),
            ping: Duration::from_secs(15),
        }
    }
}

/// Everything the server is told from outside.
pub struct Settings {
    /// The `<rig>` in `agent:<rig>`.
    pub rig: String,
    pub version: String,
    pub store: Arc<dyn Store>,
    pub clock: Box<dyn Clock>,
    pub log: Log,
    pub waits: Waits,
}

/// Read a listen address from the config: an IP address and a port, and not
/// an address that means "every network this PC is on".
pub fn parse_listen(text: &str) -> Result<SocketAddr, String> {
    let address: SocketAddr = text.parse().map_err(|_| {
        "must be an IP address and a port, such as 127.0.0.1:7420 or [::1]:7420, not a name"
            .to_string()
    })?;
    if is_wildcard(address.ip()) {
        return Err(wildcard_refusal(address));
    }
    if address.port() == 0 {
        return Err("needs a port the Car Thing can be told, not 0".to_string());
    }
    Ok(address)
}

/// `0.0.0.0`, `::` and the IPv4 wildcard written as an IPv6 address.
pub fn is_wildcard(ip: IpAddr) -> bool {
    ip.is_unspecified() || ip.to_canonical().is_unspecified()
}

fn wildcard_refusal(address: SocketAddr) -> String {
    format!(
        "refusing to listen on {address}: {} means every network this PC is on, and the agent \
         serves only the USB link to the Car Thing. Give the PC's own address on that link",
        address.ip()
    )
}

/// A listening socket nobody else can share the address of.
fn listener_on(address: SocketAddr) -> io::Result<TcpListener> {
    let socket = match address {
        SocketAddr::V4(_) => TcpSocket::new_v4()?,
        SocketAddr::V6(_) => TcpSocket::new_v6()?,
    };
    // On Windows another program could otherwise bind the same address with
    // SO_REUSEADDR and take the device's links. Elsewhere SO_REUSEADDR only
    // lets a restarted agent have its address back at once.
    #[cfg(windows)]
    exclusive(&socket)?;
    #[cfg(not(windows))]
    socket.set_reuseaddr(true)?;
    socket.bind(address)?;
    socket.listen(16)
}

#[cfg(windows)]
fn exclusive(socket: &TcpSocket) -> io::Result<()> {
    use std::os::windows::io::AsRawSocket;
    use windows_sys::Win32::Networking::WinSock::{
        setsockopt, SOCKET, SOL_SOCKET, SO_EXCLUSIVEADDRUSE,
    };

    let on: i32 = 1;
    // SAFETY: the socket is open for as long as `socket` is borrowed, and the
    // option value is four readable bytes, which is the length given.
    let failed = unsafe {
        setsockopt(
            socket.as_raw_socket() as SOCKET,
            SOL_SOCKET,
            SO_EXCLUSIVEADDRUSE,
            (&raw const on).cast(),
            size_of::<i32>() as i32,
        )
    };
    match failed {
        0 => Ok(()),
        _ => Err(io::Error::last_os_error()),
    }
}

/// The links that are open, oldest first, each with the bell that closes it.
#[derive(Default)]
struct Links {
    untrusted: VecDeque<(u64, Arc<Notify>)>,
    trusted: VecDeque<(u64, Arc<Notify>)>,
}

/// Pairing in progress. Nothing here is on disk.
#[derive(Default)]
struct Pairing {
    /// The link that has an offer out and is waiting for a press.
    offering: Option<u64>,
    /// A token the device accepted but has not proved yet.
    accepted: Option<(Token, u64)>,
}

struct Shared {
    rig: String,
    version: String,
    store: Arc<dyn Store>,
    clock: Box<dyn Clock>,
    log: Log,
    waits: Waits,
    next_id: AtomicU64,
    links: Mutex<Links>,
    pairing: Mutex<Pairing>,
}

fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|broken| broken.into_inner())
}

impl Shared {
    fn say(&self, line: &str) {
        (self.log)(line);
    }

    fn number(&self) -> u64 {
        self.next_id.fetch_add(1, Ordering::Relaxed)
    }

    /// A place for a new link. When they are all taken the oldest link that
    /// has proved nothing goes.
    fn admit(&self, link: u64) -> Arc<Notify> {
        let bell = Arc::new(Notify::new());
        let mut links = locked(&self.links);
        if links.untrusted.len() >= MAX_UNTRUSTED {
            if let Some((_, oldest)) = links.untrusted.pop_front() {
                oldest.notify_one();
            }
        }
        links.untrusted.push_back((link, Arc::clone(&bell)));
        bell
    }

    /// The link waits for a person now. There is one of these at most, and it
    /// is not closed to make room.
    fn set_aside(&self, link: u64) {
        locked(&self.links).untrusted.retain(|(id, _)| *id != link);
    }

    /// The link proved the token. It may take the place of the oldest link
    /// that did so before it, never the other way round.
    fn trust(&self, link: u64, bell: Arc<Notify>) {
        let mut links = locked(&self.links);
        links.untrusted.retain(|(id, _)| *id != link);
        links.trusted.push_back((link, bell));
        if links.trusted.len() > MAX_TRUSTED {
            if let Some((_, oldest)) = links.trusted.pop_front() {
                oldest.notify_one();
            }
        }
    }

    /// The link is over, however it ended.
    fn forget(&self, link: u64) {
        let mut links = locked(&self.links);
        links.untrusted.retain(|(id, _)| *id != link);
        links.trusted.retain(|(id, _)| *id != link);
        drop(links);
        let mut pairing = locked(&self.pairing);
        if pairing.offering == Some(link) {
            pairing.offering = None;
        }
    }

    /// The token a device accepted and has yet to prove, while it is fresh.
    fn accepted(&self) -> Option<Token> {
        let mut pairing = locked(&self.pairing);
        let now = self.clock.now_ms();
        if pairing
            .accepted
            .as_ref()
            .is_some_and(|(_, until)| *until < now)
        {
            pairing.accepted = None;
        }
        pairing.accepted.as_ref().map(|(token, _)| token.clone())
    }
}

/// Run something that may touch a disk without holding up the links.
async fn off_thread<T: Send + 'static>(
    work: impl FnOnce() -> io::Result<T> + Send + 'static,
) -> io::Result<T> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(io::Error::other)?
}

/// The listening socket. Nothing is accepted until [`Server::run`].
pub struct Server {
    listener: TcpListener,
    shared: Arc<Shared>,
}

impl Server {
    /// Listen on exactly `address`. A wildcard address is refused here as
    /// well, so no caller can open the agent to every network by mistake.
    pub async fn bind(address: SocketAddr, settings: Settings) -> io::Result<Server> {
        let invalid = |problem: String| io::Error::new(io::ErrorKind::InvalidInput, problem);
        if is_wildcard(address.ip()) {
            return Err(invalid(wildcard_refusal(address)));
        }
        if Source::parse(&format!("agent:{}", settings.rig)).is_err() {
            let problem = "the rig name may only hold a to z, 0 to 9 and -";
            return Err(invalid(problem.to_string()));
        }
        let listener = listener_on(address)?;
        let shared = Shared {
            rig: settings.rig,
            version: settings.version,
            store: settings.store,
            clock: settings.clock,
            log: settings.log,
            waits: settings.waits,
            next_id: AtomicU64::new(1),
            links: Mutex::default(),
            pairing: Mutex::default(),
        };
        Ok(Server {
            listener,
            shared: Arc::new(shared),
        })
    }

    /// The address in use, which tells a test the port it was given.
    pub fn local_addr(&self) -> io::Result<SocketAddr> {
        self.listener.local_addr()
    }

    /// Serve links until the program ends.
    pub async fn run(self) -> Infallible {
        loop {
            let (stream, peer) = match self.listener.accept().await {
                Ok(link) => link,
                Err(error) => {
                    self.shared
                        .say(&format!("could not accept a link: {error}"));
                    tokio::time::sleep(Duration::from_secs(1)).await;
                    continue;
                }
            };
            let shared = Arc::clone(&self.shared);
            let id = shared.number();
            let bell = shared.admit(id);
            tokio::spawn(async move {
                let link = pin!(serve(stream, peer, id, Arc::clone(&bell), &shared));
                let rung = pin!(bell.notified());
                if let Either::Right(_) = select(link, rung).await {
                    shared.say(&format!(
                        "link {peer}: closed to make room for a newer link"
                    ));
                }
                shared.forget(id);
            });
        }
    }
}

/// Decide on the HTTP upgrade before any WebSocket frame is read.
fn check_request(request: &Request, response: Response) -> Result<Response, ErrorResponse> {
    let refuse = |status: StatusCode| {
        let mut refusal = ErrorResponse::new(None);
        *refusal.status_mut() = status;
        refusal
    };
    if request.uri().path() != PATH {
        return Err(refuse(StatusCode::NOT_FOUND));
    }
    // A browser always says which page opened the socket, and the device core
    // is not a browser. Without this, any web page open on this PC could talk
    // to the agent.
    if request.headers().contains_key("origin") {
        return Err(refuse(StatusCode::FORBIDDEN));
    }
    Ok(response)
}

async fn serve(
    stream: TcpStream,
    peer: SocketAddr,
    id: u64,
    bell: Arc<Notify>,
    shared: &Arc<Shared>,
) {
    // Small buffers: the frames are small and the agent's memory is counted.
    let config = WebSocketConfig::default()
        .read_buffer_size(4 * 1024)
        .write_buffer_size(4 * 1024)
        .max_write_buffer_size(4 * MAX_FRAME_BYTES)
        .max_message_size(Some(MAX_FRAME_BYTES))
        .max_frame_size(Some(MAX_FRAME_BYTES));
    let upgrade = accept_hdr_async_with_config(stream, check_request, Some(config));
    let socket = match timeout(shared.waits.handshake, upgrade).await {
        Ok(Ok(socket)) => socket,
        Ok(Err(_)) | Err(_) => {
            shared.say(&format!(
                "refused {peer}: not a WebSocket upgrade for {PATH}"
            ));
            return;
        }
    };
    let mut link = Link {
        socket,
        peer,
        id,
        shared: Arc::clone(shared),
    };
    match link.authenticate().await {
        Ok(()) => {
            shared.trust(id, bell);
            link.listen().await;
        }
        Err(refusal) => link.refuse(refusal).await,
    }
}

/// Why a link is closed before it is trusted.
struct Refusal {
    /// The `code` of the `error` that says so. None closes without a word.
    code: Option<&'static str>,
    /// For the log. Never holds a token, nor text the other side chose.
    line: String,
    /// The `id` of the frame being answered.
    re: Option<String>,
}

impl Refusal {
    fn new(code: &'static str, line: impl Into<String>, re: Option<String>) -> Refusal {
        Refusal {
            code: Some(code),
            line: line.into(),
            re,
        }
    }

    fn bad_frame(error: DecodeError) -> Refusal {
        let line = format!("bad frame ({:?})", error.kind());
        Refusal::new("bad_frame", line, error.id)
    }

    fn silent(line: &str) -> Refusal {
        Refusal {
            code: None,
            line: line.to_string(),
            re: None,
        }
    }
}

/// All a peer that is not trusted is told. What went wrong on this PC, such
/// as the text of a disk error, stays in the log.
fn told(code: &str) -> &'static str {
    match code {
        "bad_frame" => "the frame is not valid protocol v0",
        "not_paired" => "this agent is not paired, and pairing is not open on the PC",
        "pairing_busy" => "another link is being offered pairing",
        "pairing_declined" => "the device declined to pair",
        "pairing_failed" => "the agent could not finish pairing; its log says why",
        "unavailable" => "the agent cannot read its config; its log says why",
        _ => "not authorized",
    }
}

/// What came in on a link.
enum Heard {
    Frame(String),
    /// A ping, a pong or anything else that only shows the other side is there.
    Life,
}

struct Link {
    socket: WebSocketStream<TcpStream>,
    peer: SocketAddr,
    id: u64,
    shared: Arc<Shared>,
}

impl Link {
    /// The first frames of a link: `hello`, pairing when there is no token,
    /// and a proof of the token from each side. Returns once the agent's own
    /// `hello` has gone out.
    async fn authenticate(&mut self) -> Result<(), Refusal> {
        let envelope = self.expect_frame("hello").await?;
        let hello_id = Some(envelope.id);
        let (hello, core_nonce) = match envelope.payload {
            Payload::Hello(hello) if hello.role == CORE_ROLE && envelope.from == Source::Device => {
                match hello.nonce.clone() {
                    Some(nonce) => (hello, nonce),
                    None => {
                        let line = "a hello without a nonce";
                        return Err(Refusal::new("unauthorized", line, hello_id));
                    }
                }
            }
            _ => {
                let line = "the first frame must be a device core's hello";
                return Err(Refusal::new("unauthorized", line, hello_id));
            }
        };

        let store = Arc::clone(&self.shared.store);
        let stored = off_thread(move || store.token()).await.map_err(|error| {
            let line = format!("could not read the token: {error}");
            Refusal::new("unavailable", line, hello_id.clone())
        })?;
        // `asked` is the frame the challenge answers.
        let (token, is_new, asked) = match (stored, self.shared.accepted()) {
            (Some(token), _) => (token, false, hello_id.clone()),
            (None, Some(token)) => (token, true, hello_id.clone()),
            (None, None) => {
                let (token, answer_id) = self.pair(&hello_id).await?;
                (token, true, Some(answer_id))
            }
        };

        let agent_nonce = Nonce::from_bytes(&random().map_err(|error| {
            let line = format!("could not make a nonce: {error}");
            Refusal::new("unavailable", line, hello_id.clone())
        })?);
        let challenge = Payload::AuthChallenge(AuthChallengePayload {
            proof: proof(&token, Prover::Agent, &core_nonce, &agent_nonce),
            nonce: agent_nonce.clone(),
        });
        let challenge_id = self
            .send(challenge, asked)
            .await
            .ok_or_else(|| Refusal::silent("closed before the challenge"))?;

        let envelope = self.expect_frame("its proof").await?;
        let asked = Some(envelope.id);
        let expected = proof(&token, Prover::Core, &core_nonce, &agent_nonce);
        match envelope.payload {
            // `==` on a proof looks at every byte, whatever the first ones are.
            Payload::AuthProof(theirs)
                if envelope.re.as_deref() == Some(challenge_id.as_str())
                    && theirs.proof == expected => {}
            _ => {
                let line = "the proof of the token is missing or wrong";
                return Err(Refusal::new("unauthorized", line, asked));
            }
        }

        if is_new {
            self.keep(token, &asked).await?;
        }
        let answer = Payload::Hello(HelloPayload {
            role: ROLE.to_string(),
            rig: Some(self.shared.rig.clone()),
            version: self.shared.version.clone(),
            nonce: None,
            time_ms: Some(self.shared.clock.now_ms()),
            utc_offset_min: Some(self.shared.clock.utc_offset_min()),
        });
        self.send(answer, hello_id)
            .await
            .ok_or_else(|| Refusal::silent("closed before the answer to hello"))?;
        let version: String = hello.version.chars().take(32).collect();
        self.say(&format!("trusted: device core {version:?}"));
        Ok(())
    }

    /// Offer a new token, if the person at the PC opened pairing, and return
    /// it with the `id` of the answer when the device says yes. Nothing is
    /// stored here: that waits for the device to prove it has the token.
    async fn pair(&mut self, hello_id: &Option<String>) -> Result<(Token, String), Refusal> {
        let (store, now) = (Arc::clone(&self.shared.store), self.shared.clock.now_ms());
        let open = off_thread(move || Ok(store.pairing_open(now))).await;
        if !open.unwrap_or(false) {
            let line = "not paired, and pairing is not open";
            return Err(Refusal::new("not_paired", line, hello_id.clone()));
        }
        {
            let mut pairing = locked(&self.shared.pairing);
            if pairing.offering.is_some() {
                let line = "another link has a pairing offer out";
                return Err(Refusal::new("pairing_busy", line, hello_id.clone()));
            }
            // Cleared when this link ends, whatever way it ends.
            pairing.offering = Some(self.id);
        }
        self.shared.set_aside(self.id);

        let token = Token::from_bytes(&random().map_err(|error| {
            let line = format!("could not make a token: {error}");
            Refusal::new("pairing_failed", line, hello_id.clone())
        })?);
        let offer = Payload::PairOffer(PairOfferPayload {
            rig: self.shared.rig.clone(),
            token: token.clone(),
        });
        let offer_id = self
            .send(offer, hello_id.clone())
            .await
            .ok_or_else(|| Refusal::silent("closed before the pairing offer"))?;
        self.say("offered to pair; waiting for a press on the device");

        let wait = self.shared.waits.pairing;
        let Ok(answer) = timeout(wait, self.next_frame()).await else {
            return Err(Refusal::silent("no answer to the pairing offer in time"));
        };
        let answer = answer.ok_or_else(|| Refusal::silent("closed without pairing"))?;
        let envelope = Envelope::decode(&answer).map_err(Refusal::bad_frame)?;
        let asked = Some(envelope.id.clone());
        let accepted = match envelope.payload {
            Payload::PairAnswer(answer) if envelope.re.as_deref() == Some(offer_id.as_str()) => {
                answer.accepted
            }
            _ => {
                let line = "expected pair.answer to the offer";
                return Err(Refusal::new("unauthorized", line, asked));
            }
        };
        if !accepted {
            let store = Arc::clone(&self.shared.store);
            let _ = off_thread(move || {
                store.close_pairing();
                Ok(())
            })
            .await;
            let line = "the device declined to pair";
            return Err(Refusal::new("pairing_declined", line, asked));
        }

        let until = self.shared.clock.now_ms() + wait.as_millis() as u64;
        {
            let mut pairing = locked(&self.shared.pairing);
            pairing.offering = None;
            pairing.accepted = Some((token.clone(), until));
        }
        self.say("the device accepted; waiting for it to prove the token");
        Ok((token, envelope.id))
    }

    /// The device has the token: write it down and close pairing.
    async fn keep(&mut self, token: Token, asked: &Option<String>) -> Result<(), Refusal> {
        let (store, kept) = (Arc::clone(&self.shared.store), token.clone());
        off_thread(move || store.keep(&kept))
            .await
            .map_err(|error| {
                let line = format!("could not store the token: {error}");
                Refusal::new("pairing_failed", line, asked.clone())
            })?;
        {
            let mut pairing = locked(&self.shared.pairing);
            if pairing
                .accepted
                .as_ref()
                .is_some_and(|(held, _)| *held == token)
            {
                pairing.accepted = None;
            }
        }
        let store = Arc::clone(&self.shared.store);
        let _ = off_thread(move || {
            store.close_pairing();
            Ok(())
        })
        .await;
        self.say("paired: the device proved the token and it is stored");
        Ok(())
    }

    /// A trusted link. The handlers for its messages come with their own
    /// tickets; until then a good frame is read and dropped. A link that has
    /// gone quiet is pinged, and closed when that brings nothing back.
    async fn listen(&mut self) {
        let mut pinged = false;
        loop {
            let heard = match timeout(self.shared.waits.ping, self.next_message()).await {
                Ok(Some(heard)) => heard,
                Ok(None) => break,
                Err(_) if pinged => {
                    self.say("no answer to a ping");
                    break;
                }
                Err(_) => {
                    pinged = true;
                    if self
                        .socket
                        .send(Message::Ping(Vec::new().into()))
                        .await
                        .is_err()
                    {
                        break;
                    }
                    continue;
                }
            };
            pinged = false;
            let Heard::Frame(frame) = heard else {
                continue;
            };
            match Envelope::decode(&frame) {
                Ok(envelope) => {
                    if let Some(name) = envelope.unknown_type() {
                        let name: String = name.chars().take(48).collect();
                        self.say(&format!("ignored a frame of unknown type {name:?}"));
                    }
                }
                Err(error) => {
                    self.say(&format!("answered a bad frame: {:?}", error.kind()));
                    let payload = Payload::Error(ErrorPayload {
                        code: "bad_frame".to_string(),
                        message: error.to_string(),
                        re: None,
                    });
                    if self.send(payload, error.id).await.is_none() {
                        break;
                    }
                }
            }
        }
        self.say("closed");
    }

    /// Say why, when there is something to say, and close.
    async fn refuse(mut self, refusal: Refusal) {
        self.say(&format!("refused: {}", refusal.line));
        if let Some(code) = refusal.code {
            let payload = Payload::Error(ErrorPayload {
                code: code.to_string(),
                message: told(code).to_string(),
                re: None,
            });
            if self.send(payload, refusal.re).await.is_none() {
                return;
            }
        }
        let close = CloseFrame {
            code: CloseCode::Policy,
            reason: "".into(),
        };
        let _ = self.socket.close(Some(close)).await;
    }

    /// Send one message and return its `id`, or none when the link is gone.
    async fn send(&mut self, payload: Payload, re: Option<String>) -> Option<String> {
        let id = format!("a{}", self.shared.number());
        let from = Source::Agent(self.shared.rig.clone());
        let mut envelope = Envelope::new(id.clone(), self.shared.clock.now_ms(), from, payload);
        envelope.re = re;
        let text = match envelope.encode() {
            Ok(text) => text,
            Err(error) => {
                self.say(&format!("could not write a frame: {error}"));
                return None;
            }
        };
        self.socket.send(Message::text(text)).await.ok()?;
        Some(id)
    }

    /// The next frame of a link that is not trusted yet, read as protocol v0.
    /// Pings do not buy more time.
    async fn expect_frame(&mut self, what: &str) -> Result<Envelope, Refusal> {
        let wait = self.shared.waits.hello;
        let Ok(frame) = timeout(wait, self.next_frame()).await else {
            return Err(Refusal::silent(&format!("did not send {what} in time")));
        };
        let frame = frame.ok_or_else(|| Refusal::silent(&format!("closed before {what}")))?;
        Envelope::decode(&frame).map_err(Refusal::bad_frame)
    }

    /// The next frame of text, or none when the link has closed or broken.
    async fn next_frame(&mut self) -> Option<String> {
        loop {
            if let Heard::Frame(text) = self.next_message().await? {
                return Some(text);
            }
        }
    }

    async fn next_message(&mut self) -> Option<Heard> {
        match self.socket.next().await? {
            Ok(Message::Text(text)) => Some(Heard::Frame(text.as_str().to_string())),
            // The protocol is text only. This is not JSON, and decoding it
            // says so in the same way as any other bad frame.
            Ok(Message::Binary(_)) => Some(Heard::Frame(String::new())),
            Ok(Message::Ping(_) | Message::Pong(_) | Message::Frame(_)) => Some(Heard::Life),
            Ok(Message::Close(_)) | Err(_) => None,
        }
    }

    fn say(&self, line: &str) {
        self.shared.say(&format!("link {}: {line}", self.peer));
    }
}

/// 32 bytes from the operating system's random source.
fn random() -> io::Result<[u8; 32]> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
    Ok(bytes)
}

#[cfg(test)]
mod tests;
