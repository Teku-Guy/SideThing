//! The protocol WebSocket: one address, one path, and nothing read from a link
//! until it has shown the shared token. The rules are in the "Auth and
//! pairing" part of `protocol/PROTOCOL.md`.
//!
//! The token is never written to the log. It lives in [`Token`], which does not
//! show itself, and no line here is built from one.

use crate::clock::Clock;
use futures_util::{SinkExt, StreamExt};
use sidething_protocol::{
    DecodeError, Envelope, ErrorPayload, HelloPayload, PairOfferPayload, Payload, Source, Token,
};
use std::io;
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::net::{TcpListener, TcpStream};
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

/// Links open at once. One device core connects, so the rest is slack for a
/// link that has not noticed yet that it is dead.
pub const MAX_LINKS: usize = 4;

/// What the agent's `hello` gives as its role.
const ROLE: &str = "agent";

/// Where a token goes when the device has accepted it.
pub trait TokenStore: Send + Sync {
    fn store(&self, token: &Token) -> io::Result<()>;
}

/// One line for the agent's log.
pub type Log = Arc<dyn Fn(&str) + Send + Sync>;

/// How long a link may take over each step before it is closed.
#[derive(Debug, Clone, Copy)]
pub struct Waits {
    /// The HTTP upgrade.
    pub handshake: Duration,
    /// The first frame.
    pub hello: Duration,
    /// The answer to a pairing offer, which waits for a person.
    pub pairing: Duration,
}

impl Default for Waits {
    fn default() -> Waits {
        Waits {
            handshake: Duration::from_secs(10),
            hello: Duration::from_secs(10),
            pairing: Duration::from_secs(120),
        }
    }
}

/// Everything the server is told from outside.
pub struct Settings {
    /// The `<rig>` in `agent:<rig>`.
    pub rig: String,
    pub version: String,
    /// The shared token, or none while no device is paired.
    pub token: Option<Token>,
    pub store: Box<dyn TokenStore>,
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

struct Shared {
    rig: String,
    version: String,
    token: Mutex<Option<Token>>,
    store: Box<dyn TokenStore>,
    clock: Box<dyn Clock>,
    log: Log,
    waits: Waits,
    next_id: AtomicU64,
    links: AtomicUsize,
}

impl Shared {
    fn say(&self, line: &str) {
        (self.log)(line);
    }

    fn token(&self) -> Option<Token> {
        let token = self
            .token
            .lock()
            .unwrap_or_else(|broken| broken.into_inner());
        token.clone()
    }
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
        let listener = TcpListener::bind(address).await?;
        let shared = Shared {
            rig: settings.rig,
            version: settings.version,
            token: Mutex::new(settings.token),
            store: settings.store,
            clock: settings.clock,
            log: settings.log,
            waits: settings.waits,
            next_id: AtomicU64::new(1),
            links: AtomicUsize::new(0),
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

    /// Whether a device has been paired.
    pub fn is_paired(&self) -> bool {
        self.shared.token().is_some()
    }

    /// Serve links until the program ends.
    pub async fn run(self) {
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
            let Some(slot) = Slot::take(&self.shared) else {
                let line = format!("refused {peer}: {MAX_LINKS} links are open already");
                self.shared.say(&line);
                continue;
            };
            let shared = Arc::clone(&self.shared);
            tokio::spawn(async move {
                serve(stream, peer, shared).await;
                drop(slot);
            });
        }
    }
}

/// One of the [`MAX_LINKS`] places, given back when the link ends.
struct Slot(Arc<Shared>);

impl Slot {
    fn take(shared: &Arc<Shared>) -> Option<Slot> {
        if shared.links.fetch_add(1, Ordering::SeqCst) >= MAX_LINKS {
            shared.links.fetch_sub(1, Ordering::SeqCst);
            return None;
        }
        Some(Slot(Arc::clone(shared)))
    }
}

impl Drop for Slot {
    fn drop(&mut self) {
        self.0.links.fetch_sub(1, Ordering::SeqCst);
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
    // to the agent, and pair with it while it has no token.
    if request.headers().contains_key("origin") {
        return Err(refuse(StatusCode::FORBIDDEN));
    }
    Ok(response)
}

async fn serve(stream: TcpStream, peer: SocketAddr, shared: Arc<Shared>) {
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
        shared,
    };
    match link.authenticate().await {
        Ok(()) => link.listen().await,
        Err(refusal) => link.refuse(refusal).await,
    }
}

/// Why a link is closed before it is trusted.
struct Refusal {
    /// The `code` of the `error` that says so. None closes without a word.
    code: Option<&'static str>,
    /// For the other side. Never holds a token.
    message: String,
    /// For the log. Never holds a token, nor text the other side chose.
    line: String,
    /// The `id` of the frame being answered.
    re: Option<String>,
}

impl Refusal {
    fn new(code: &'static str, reason: &str, re: Option<String>) -> Refusal {
        Refusal {
            code: Some(code),
            message: reason.to_string(),
            line: reason.to_string(),
            re,
        }
    }

    /// The sender is told what was wrong with its frame. The log gets only
    /// the kind, because the details repeat parts of a frame nobody vouched for.
    fn bad_frame(error: DecodeError) -> Refusal {
        Refusal {
            code: Some("bad_frame"),
            message: error.to_string(),
            line: format!("bad frame ({:?})", error.kind()),
            re: error.id,
        }
    }

    fn silent(reason: &str) -> Refusal {
        Refusal {
            code: None,
            message: String::new(),
            line: reason.to_string(),
            re: None,
        }
    }
}

struct Link {
    socket: WebSocketStream<TcpStream>,
    peer: SocketAddr,
    shared: Arc<Shared>,
}

impl Link {
    /// The first frames of a link: `hello`, and pairing when there is no
    /// token yet. Returns once the agent's own `hello` has gone out.
    async fn authenticate(&mut self) -> Result<(), Refusal> {
        let wait = self.shared.waits.hello;
        let Ok(first) = timeout(wait, self.next_frame()).await else {
            return Err(Refusal::silent("no hello in time"));
        };
        let first = first.ok_or_else(|| Refusal::silent("closed before hello"))?;
        let envelope = Envelope::decode(&first).map_err(Refusal::bad_frame)?;
        let asked = Some(envelope.id);
        let Payload::Hello(hello) = envelope.payload else {
            let reason = "the first frame must be hello";
            return Err(Refusal::new("unauthorized", reason, asked));
        };

        match self.shared.token() {
            // `==` on a token looks at every byte, whatever the first ones are.
            Some(expected) if hello.token.as_ref() == Some(&expected) => {}
            Some(_) => {
                let reason = "the token is missing or wrong";
                return Err(Refusal::new("unauthorized", reason, asked));
            }
            None => self.pair(&asked).await?,
        }

        let answer = Payload::Hello(HelloPayload {
            role: ROLE.to_string(),
            rig: Some(self.shared.rig.clone()),
            version: self.shared.version.clone(),
            token: None,
            time_ms: Some(self.shared.clock.now_ms()),
            utc_offset_min: Some(self.shared.clock.utc_offset_min()),
        });
        self.send(answer, asked)
            .await
            .ok_or_else(|| Refusal::silent("closed before the answer to hello"))?;
        let version: String = hello.version.chars().take(32).collect();
        self.say(&format!("connected: device core {version:?}"));
        Ok(())
    }

    /// Offer a new token and keep it only if the device says yes.
    async fn pair(&mut self, hello_id: &Option<String>) -> Result<(), Refusal> {
        let token = new_token().map_err(|error| {
            let reason = format!("could not make a token: {error}");
            Refusal::new("pairing_failed", &reason, hello_id.clone())
        })?;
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
        let asked = Some(envelope.id);
        let accepted = match envelope.payload {
            Payload::PairAnswer(answer) if envelope.re.as_deref() == Some(offer_id.as_str()) => {
                answer.accepted
            }
            _ => {
                let reason = "expected pair.answer to the offer";
                return Err(Refusal::new("unauthorized", reason, asked));
            }
        };
        if !accepted {
            let reason = "the device declined to pair";
            return Err(Refusal::new("pairing_declined", reason, asked));
        }

        // Held from the check to the change, so two links cannot both win.
        let mut current = self
            .shared
            .token
            .lock()
            .unwrap_or_else(|broken| broken.into_inner());
        if current.is_some() {
            let reason = "another device was paired first";
            return Err(Refusal::new("unauthorized", reason, asked));
        }
        if let Err(error) = self.shared.store.store(&token) {
            let reason = format!("could not store the token: {error}");
            return Err(Refusal::new("pairing_failed", &reason, asked));
        }
        *current = Some(token);
        drop(current);
        self.say("paired: the device accepted and the token is stored");
        Ok(())
    }

    /// A trusted link. The handlers for its messages come with their own
    /// tickets; until then a good frame is read and dropped.
    async fn listen(&mut self) {
        while let Some(frame) = self.next_frame().await {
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
                message: refusal.message,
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
        let number = self.shared.next_id.fetch_add(1, Ordering::Relaxed);
        let id = format!("a{number}");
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

    /// The next frame of text, or none when the link has closed or broken.
    async fn next_frame(&mut self) -> Option<String> {
        loop {
            match self.socket.next().await? {
                Ok(Message::Text(text)) => return Some(text.as_str().to_string()),
                // The protocol is text only. This is not JSON, and decoding it
                // says so in the same way as any other bad frame.
                Ok(Message::Binary(_)) => return Some(String::new()),
                Ok(Message::Ping(_) | Message::Pong(_) | Message::Frame(_)) => {}
                Ok(Message::Close(_)) | Err(_) => return None,
            }
        }
    }

    fn say(&self, line: &str) {
        self.shared.say(&format!("link {}: {line}", self.peer));
    }
}

/// 32 bytes from the operating system's random source, as lowercase hex.
fn new_token() -> io::Result<Token> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
    let hex: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    Ok(Token::new(hex))
}

#[cfg(test)]
mod tests;
