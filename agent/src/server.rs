//! The protocol WebSocket: one address, one path, and nothing read from a link
//! until it has proved it holds the shared token. The rules are in the "Auth
//! and pairing" part of `protocol/PROTOCOL.md`.
//!
//! The token is never written to the log. It lives in [`Token`], which does not
//! show itself, and no line here is built from one. A peer that is not trusted
//! yet is told a fixed text; the details go to the log only.

use crate::clock::Clock;
use crate::media::{Media, Refused};
use futures_util::future::{select, Either};
use futures_util::{SinkExt, StreamExt};
use sidething_protocol::{
    proof, AudioStatePayload, AuthChallengePayload, DecodeError, Envelope, ErrorKind, ErrorPayload,
    HelloPayload, Nonce, PairOfferPayload, Payload, Prover, Source, TimeNowPayload, Token,
};
use std::collections::VecDeque;
use std::io;
use std::net::{IpAddr, SocketAddr, UdpSocket};
use std::pin::pin;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::OnceLock;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tokio::net::{TcpListener, TcpSocket, TcpStream};
use tokio::sync::{watch, Notify};
use tokio::task::JoinHandle;
use tokio::time::{timeout, timeout_at, Instant};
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

/// Links that have not proved the token yet, counted from the TCP accept. One
/// more closes the oldest link of the source address that holds the most, so
/// an address that keeps connecting pushes out its own links. That does not
/// help against many source addresses at once, or a forged one.
pub const MAX_UNTRUSTED: usize = 3;

/// Accept errors in a row before the listener is given up and bound again.
pub const MAX_ACCEPT_ERRORS: u32 = 5;

/// Refusals written to the log in one minute. The rest are counted, so a
/// flood of bad links cannot push the lines that matter out of the log.
pub const REFUSALS_LOGGED_PER_MINUTE: u32 = 10;

/// Links that have proved the token. One device core connects; the second
/// place is for its new link while the old one is not known to be dead yet.
/// One more replaces the oldest.
pub const MAX_TRUSTED: usize = 2;

/// What the agent's `hello` gives as its role, and what a core's must give.
const ROLE: &str = "agent";
const CORE_ROLE: &str = "core";

/// How long pairing stays open after the person at the PC opens it.
pub const PAIRING_OPEN_MS: u64 = 120_000;

/// A pairing as the person at the PC opened it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Opening {
    /// Unix milliseconds.
    pub opened_ms: u64,
    /// New for every opening, so an offer knows which pairing it was made in.
    pub id: String,
}

impl Opening {
    /// Whether its two minutes are over. Not so for one dated in the future:
    /// that one is not believed, and not judged either.
    pub fn is_past_at(&self, now_ms: u64) -> bool {
        self.opened_ms <= now_ms && now_ms - self.opened_ms > PAIRING_OPEN_MS
    }

    /// Its id, while it was opened no more than [`PAIRING_OPEN_MS`] ago. A
    /// time in the future is not believed, so a bad file cannot hold pairing
    /// open.
    pub fn fresh_at(&self, now_ms: u64) -> Option<String> {
        let fresh = self.opened_ms <= now_ms && now_ms - self.opened_ms <= PAIRING_OPEN_MS;
        fresh.then(|| self.id.clone())
    }
}

/// Why a token was not kept.
#[derive(Debug)]
pub enum KeepError {
    /// The pairing it was offered in has been closed or opened anew since.
    WindowClosed,
    /// There is a token already. It is never written over.
    AlreadyPaired,
    /// The write is not wanted any more: the link that asked has stopped
    /// waiting or is gone, or the pairing ended on another link.
    NotWanted,
    Failed(io::Error),
}

/// The token and the pairing switch, kept outside the server: in the config
/// file when the agent runs, in memory in the tests. Every call may touch a
/// disk, so the server makes them off its own thread.
pub trait Store: Send + Sync + 'static {
    /// The token of the paired device and the pairing the person at the PC
    /// opened, in one look, so that the two belong to the same moment. Read
    /// again for every new link and while a link is open, so that taking the
    /// token out unpairs without a restart.
    ///
    /// The pairing is as it is on disk: when it was opened and its id, or
    /// none when no pairing is open. The server judges its age. An error for
    /// either means it could not be read, which is not "no token" and not
    /// "closed". A store whose writes take more than one step has to make
    /// this wait for them; the config file does, with its lock.
    fn read(&self) -> (io::Result<Option<Token>>, io::Result<Option<Opening>>);
    /// Keep the token of a device that has just paired, if `window` is still
    /// the open pairing and there is no token yet, and close the pairing.
    ///
    /// This runs off the server's thread and may get its turn late, behind
    /// a disk that hangs. `wanted` says whether the token should still be
    /// stored: it is asked when the write gets its turn and again right
    /// before it changes anything, and when it says no, nothing is stored
    /// and the answer is [`KeepError::NotWanted`]. A write that has begun to
    /// change things is not taken back.
    fn keep(
        &self,
        token: &Token,
        window: &str,
        wanted: &(dyn Fn() -> bool + Sync),
    ) -> Result<(), KeepError>;
    /// The device declined: close that pairing, if it is still the open one.
    /// A pairing opened since is somebody else's and stays open. An error
    /// means pairing may still be open.
    fn close_pairing(&self, window: &str) -> io::Result<()>;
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
    /// How often a trusted link is pinged, whatever else is sent or heard. A
    /// link that was not heard from between two pings is closed. The token is
    /// read again this often too, and the store gets this long to answer.
    pub ping: Duration,
    /// One frame going out. A peer that stops reading is closed after this.
    pub send: Duration,
    /// How long the store gets for one step of a link that is not trusted
    /// yet, however often it is asked in that step and a second try included:
    /// from the hello to the challenge, the offer or an error, and from an
    /// accepting answer to the challenge. From the proof to the agent's hello
    /// it gets twice this and one `recheck`, because a token may be written
    /// in between. The write itself gets this long. With 4 seconds that is 4,
    /// 4 and 9, inside the 5, 5 and 10 a device core waits.
    pub store: Duration,
    /// How often a link with an offer out looks whether its pairing is still
    /// the open one, and how long a failed read of the token waits for its
    /// one retry.
    pub recheck: Duration,
    /// How often a trusted link is told the PC's time, the first time this
    /// long after the agent's hello.
    pub time: Duration,
    /// How often a trusted link looks whether there is a new `media.state`
    /// to send.
    pub media: Duration,
}

impl Default for Waits {
    fn default() -> Waits {
        Waits {
            handshake: Duration::from_secs(3),
            hello: Duration::from_secs(3),
            pairing: Duration::from_secs(120),
            ping: Duration::from_secs(15),
            send: Duration::from_secs(5),
            store: Duration::from_secs(4),
            recheck: Duration::from_secs(1),
            time: Duration::from_secs(60),
            media: Duration::from_millis(250),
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
    /// Whether a link from one of this PC's own addresses is served. None
    /// decides by the address: yes on loopback, no anywhere else.
    pub serve_own_addresses: Option<bool>,
    /// What is playing on this PC. None serves no media: nothing is sent,
    /// and a `media.command` is answered `no_player`.
    pub media: Option<Media>,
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

/// Whether an address is on this PC or on a network next to it: loopback,
/// link-local or private. `listen` may be any address that is not a wildcard;
/// one outside these ranges gets a warning in the log.
pub fn is_near(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(ip) => ip.is_loopback() || ip.is_link_local() || ip.is_private(),
        IpAddr::V6(ip) => {
            let first = ip.segments()[0];
            ip.is_loopback() || first & 0xffc0 == 0xfe80 || first & 0xfe00 == 0xfc00
        }
    }
}

/// Whether `peer` is an address of this PC. Only a local address can be
/// bound, so that is what is tried, on a UDP socket that is closed at once.
fn is_own_address(peer: SocketAddr) -> bool {
    let mut local = peer;
    local.set_port(0);
    is_own(UdpSocket::bind(local).map(drop))
}

/// Only "that address is not on this machine" says it is somebody else's.
/// Any other failure tells nothing, and then the link is not served.
fn is_own(bound: io::Result<()>) -> bool {
    !bound.is_err_and(|error| error.kind() == io::ErrorKind::AddrNotAvailable)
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

/// What closes a link from outside, with the reason for the log.
#[derive(Default)]
struct Bell {
    notify: Notify,
    why: OnceLock<&'static str>,
}

impl Bell {
    /// Close the link this bell belongs to. The first reason given is kept.
    fn ring(&self, why: &'static str) {
        let _ = self.why.set(why);
        self.notify.notify_one();
    }

    async fn rung(&self) -> &'static str {
        self.notify.notified().await;
        self.why.get().copied().unwrap_or("closed")
    }
}

/// The links that are open, oldest first, each with the bell that closes it.
#[derive(Default)]
struct Links {
    untrusted: VecDeque<(u64, IpAddr, Arc<Bell>)>,
    trusted: VecDeque<(u64, Arc<Bell>)>,
}

/// The link that has an offer out and is waiting for a press.
struct Offering {
    link: u64,
    from: IpAddr,
    /// The pairing the offer was made in.
    window: String,
    bell: Arc<Bell>,
}

/// A token the device accepted but has not proved yet.
#[derive(Clone)]
struct Accepted {
    token: Token,
    /// Two minutes after the offer was sent, whenever the answer came.
    until: Instant,
    /// The pairing it was offered in.
    window: String,
}

/// Pairing in progress. Nothing here is on disk.
#[derive(Default)]
struct Pairing {
    offering: Option<Offering>,
    accepted: Option<Accepted>,
    /// The pairing that is over for this agent: the device said no in it, or
    /// it failed. No more offers are made in it, also when its file is still
    /// there. In memory only: it does not outlive this listener.
    ended: VecDeque<String>,
}

/// Ended pairings that are remembered. More than one, so that an older
/// pairing that fails late does not push out a newer one that was declined.
pub const ENDED_REMEMBERED: usize = 4;

impl Pairing {
    fn end(&mut self, window: &str) {
        if self.ended.iter().any(|ended| ended == window) {
            return;
        }
        if self.ended.len() >= ENDED_REMEMBERED {
            self.ended.pop_front();
        }
        self.ended.push_back(window.to_string());
    }
}

/// Refusals said in the current minute, and how many were left unsaid.
struct Refusals {
    since: Instant,
    said: u32,
    unsaid: u32,
}

struct Shared {
    rig: String,
    version: String,
    store: Arc<dyn Store>,
    clock: Box<dyn Clock>,
    log: Log,
    waits: Waits,
    serve_own_addresses: bool,
    media: Option<Media>,
    next_id: AtomicU64,
    links: Mutex<Links>,
    pairing: Mutex<Pairing>,
    refusals: Mutex<Refusals>,
    reads: Mutex<Reads>,
    seen: watch::Sender<(u64, Seen)>,
}

/// What the store holds, as one read found it.
#[derive(Clone)]
struct Seen {
    /// The error as text, so that every link that waited can have it.
    token: Result<Option<Token>, String>,
    opening: Result<Option<Opening>, String>,
}

impl Seen {
    fn failed(problem: &str) -> Seen {
        Seen {
            token: Err(problem.to_string()),
            opening: Err(problem.to_string()),
        }
    }

    /// A look that ended without an answer.
    fn unread() -> Seen {
        Seen::failed("the read did not run")
    }
}

/// Reads of the store. One runs at a time, and at most one more is asked for
/// behind it, however many links are waiting: a link that is closed while it
/// waits leaves nothing queued.
#[derive(Default)]
struct Reads {
    /// The number of the read that is running, or of the last one that ran.
    started: u64,
    running: bool,
    /// Somebody asked while a read was running, and needs one that starts
    /// after that.
    again: bool,
}

/// What the store holds now: the result of a read that started after this
/// was called, shared with every other link that asked in the meantime.
async fn see(shared: &Arc<Shared>) -> Seen {
    let mut done = shared.seen.subscribe();
    let wanted = {
        let mut reads = locked(&shared.reads);
        if reads.running {
            reads.again = true;
            reads.started + 1
        } else {
            reads.running = true;
            reads.started += 1;
            tokio::spawn(read_store(Arc::clone(shared)));
            reads.started
        }
    };
    loop {
        {
            let (number, seen) = &*done.borrow_and_update();
            if *number >= wanted {
                return seen.clone();
            }
        }
        if done.changed().await.is_err() {
            let stopping = "the agent is stopping".to_string();
            return Seen {
                token: Err(stopping.clone()),
                opening: Err(stopping),
            };
        }
    }
}

/// What the store holds now, for one link. A part that could not be read is
/// read once more a moment later, so a file that was just being replaced
/// costs nothing. All of it has to be done by `by`: a store that has not
/// answered by then counts as one that could not be read, because a disk
/// that hangs must not hold a link for ever.
async fn look(shared: Arc<Shared>, peer: SocketAddr, by: Instant) -> Seen {
    let once = || async {
        timeout_at(by, see(&shared))
            .await
            .unwrap_or_else(|_| Seen::failed("the disk did not answer in time"))
    };
    let seen = once().await;
    let error = match (&seen.token, &seen.opening) {
        (Err(error), _) | (_, Err(error)) => error.clone(),
        _ => return seen,
    };
    if Instant::now() + shared.waits.recheck >= by {
        return seen;
    }
    // Any peer can cause this line with a hello while the config cannot be
    // read, so it shares the limit of the refusals.
    shared.say_refusal(&format!(
        "link {peer}: could not read the config, trying once more: {error}"
    ));
    tokio::time::sleep(shared.waits.recheck).await;
    once().await
}

/// Remove the pairing file of a pairing that is over, if it is still that
/// pairing's. Nobody waits for it: when it cannot be done the log says so,
/// and the file stays until `unpair` or a new `pair`.
fn remove_pairing(shared: &Arc<Shared>, window: String) {
    let shared = Arc::clone(shared);
    tokio::spawn(async move {
        let store = Arc::clone(&shared.store);
        let closing = off_thread(move || store.close_pairing(&window));
        let problem = match timeout(shared.waits.store, closing).await {
            Ok(Some(Ok(()))) => return,
            Ok(Some(Err(error))) => error.to_string(),
            Ok(None) | Err(_) => "the disk did not answer in time".to_string(),
        };
        shared.say_refusal(&format!(
            "the pairing file of a pairing that is over could not be removed: {problem}"
        ));
    });
}

/// Sets its flag when it goes, however that happens: at the end of a
/// function, or when the future it lives in is dropped half way.
struct SetOnDrop(Arc<AtomicBool>);

impl Drop for SetOnDrop {
    fn drop(&mut self) {
        self.0.store(true, Ordering::SeqCst);
    }
}

/// Runs by itself, not inside a link, so that closing a link never leaves a
/// read half done or queued.
async fn read_store(shared: Arc<Shared>) {
    loop {
        let store = Arc::clone(&shared.store);
        let read = off_thread(move || {
            let (token, opening) = store.read();
            Seen {
                token: token.map_err(|error| error.to_string()),
                opening: opening.map_err(|error| error.to_string()),
            }
        });
        let seen = read.await.unwrap_or_else(|| Seen {
            token: Err("the read did not run".to_string()),
            opening: Err("the read did not run".to_string()),
        });
        let (number, more) = {
            let mut reads = locked(&shared.reads);
            let number = reads.started;
            let more = reads.again;
            reads.again = false;
            match more {
                true => reads.started += 1,
                false => reads.running = false,
            }
            (number, more)
        };
        shared.seen.send_replace((number, seen));
        if !more {
            return;
        }
    }
}

fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|broken| broken.into_inner())
}

impl Shared {
    fn say(&self, line: &str) {
        (self.log)(line);
    }

    /// A line about a link that was turned away, or about a frame that was
    /// ignored. The other side can cause as many of these as it likes, so only
    /// so many a minute are written.
    fn say_refusal(&self, line: &str) {
        let unsaid = {
            let mut refusals = locked(&self.refusals);
            let mut unsaid = 0;
            if refusals.since.elapsed() >= Duration::from_secs(60) {
                unsaid = refusals.unsaid;
                *refusals = Refusals {
                    since: Instant::now(),
                    said: 0,
                    unsaid: 0,
                };
            }
            if refusals.said >= REFUSALS_LOGGED_PER_MINUTE {
                refusals.unsaid += 1;
                return;
            }
            refusals.said += 1;
            unsaid
        };
        if unsaid > 0 {
            self.say(&format!(
                "{unsaid} more refusals in the last minute were not logged"
            ));
        }
        self.say(line);
    }

    fn number(&self) -> u64 {
        self.next_id.fetch_add(1, Ordering::Relaxed)
    }

    /// A place for a new link. When they are all taken, the source address
    /// that holds the most gives up its oldest, so an address that floods
    /// pushes out its own links before anyone else's.
    fn admit(&self, link: u64, from: IpAddr) -> Arc<Bell> {
        let bell = Arc::new(Bell::default());
        self.place(link, from, Arc::clone(&bell));
        bell
    }

    /// Count `link` among the links that have proved nothing yet: a new link,
    /// or one that had an offer out and has its answer now.
    fn place(&self, link: u64, from: IpAddr, bell: Arc<Bell>) {
        let mut links = locked(&self.links);
        if links.untrusted.len() >= MAX_UNTRUSTED {
            let held = |ip: &IpAddr| links.untrusted.iter().filter(|(_, at, _)| at == ip).count();
            let most = links.untrusted.iter().map(|(_, ip, _)| held(ip)).max();
            // The first of them in the queue is the oldest.
            let oldest = links
                .untrusted
                .iter()
                .position(|(_, ip, _)| Some(held(ip)) == most);
            if let Some((_, _, rung)) = oldest.and_then(|at| links.untrusted.remove(at)) {
                rung.ring("closed to make room for a newer link that has proved nothing yet");
            }
        }
        links.untrusted.push_back((link, from, bell));
    }

    /// The link waits for a person now. There is one of these at most, and it
    /// is not closed to make room.
    fn set_aside(&self, link: u64) {
        locked(&self.links).untrusted.retain(|(id, ..)| *id != link);
    }

    /// The link proved the token. It may take the place of the oldest link
    /// that did so before it, never the other way round.
    fn trust(&self, link: u64, bell: Arc<Bell>) {
        let mut links = locked(&self.links);
        links.untrusted.retain(|(id, ..)| *id != link);
        links.trusted.push_back((link, bell));
        if links.trusted.len() > MAX_TRUSTED {
            if let Some((_, oldest)) = links.trusted.pop_front() {
                oldest.ring("replaced by a newer trusted link");
            }
        }
    }

    /// The link is over, however it ended.
    fn forget(&self, link: u64) {
        let mut links = locked(&self.links);
        links.untrusted.retain(|(id, ..)| *id != link);
        links.trusted.retain(|(id, _)| *id != link);
        drop(links);
        let mut pairing = locked(&self.pairing);
        if pairing
            .offering
            .as_ref()
            .is_some_and(|offer| offer.link == link)
        {
            pairing.offering = None;
        }
    }

    /// Ring every bell: the listener is given up, and its links go with it.
    /// A new listener starts with its own count of links and its own pairing.
    fn close_all(&self) {
        let links = locked(&self.links);
        let bells = links.untrusted.iter().map(|(_, _, bell)| bell);
        for bell in bells.chain(links.trusted.iter().map(|(_, bell)| bell)) {
            bell.ring("closed with its listener, which was given up");
        }
        drop(links);
        let mut pairing = locked(&self.pairing);
        if let Some(out) = pairing.offering.take() {
            out.bell
                .ring("closed with its listener, which was given up");
        }
        pairing.accepted = None;
    }

    /// The token a device accepted and has yet to prove, while it is fresh,
    /// with the pairing it was offered in and when it runs out.
    fn accepted(&self) -> Option<Accepted> {
        let mut pairing = locked(&self.pairing);
        if pairing
            .accepted
            .as_ref()
            .is_some_and(|held| held.until <= Instant::now())
        {
            pairing.accepted = None;
        }
        pairing.accepted.clone()
    }

    /// Take the place of the link with an offer out, when this link may: there
    /// is none, it is from the same address (the same device asking again, as
    /// after losing power), or its offer was made in a pairing that is not
    /// `window`, the open one. A link that is replaced is closed. False when
    /// another address has an offer out in this pairing, or a token accepted
    /// in it waits for its proof.
    fn offer(&self, link: u64, from: IpAddr, window: &str, bell: &Arc<Bell>) -> bool {
        let mut pairing = locked(&self.pairing);
        let waiting = pairing
            .accepted
            .as_ref()
            .is_some_and(|held| held.until > Instant::now() && held.window == window);
        if waiting {
            return false;
        }
        // What is left is out of time or from a pairing that was closed.
        pairing.accepted = None;
        if let Some(out) = &pairing.offering {
            if out.from != from && out.window == window {
                return false;
            }
            out.bell
                .ring("its pairing offer was taken over by a newer link");
        }
        // Cleared when this link ends, whatever way it ends.
        pairing.offering = Some(Offering {
            link,
            from,
            window: window.to_string(),
            bell: Arc::clone(bell),
        });
        true
    }

    /// Whether a link other than `link` has an offer out in this pairing, or
    /// a token accepted in it is waiting for its proof.
    fn in_use_by_another(&self, window: &str, link: u64) -> bool {
        let pairing = locked(&self.pairing);
        let offered = pairing
            .offering
            .as_ref()
            .is_some_and(|out| out.window == window && out.link != link);
        let accepted = pairing
            .accepted
            .as_ref()
            .is_some_and(|held| held.window == window && held.until > Instant::now());
        offered || accepted
    }

    /// This pairing is over for this agent, whatever its file says.
    fn end(&self, window: &str) {
        locked(&self.pairing).end(window);
    }

    fn has_ended(&self, window: &str) -> bool {
        let pairing = locked(&self.pairing);
        pairing.ended.iter().any(|ended| ended == window)
    }

    /// The device said no on `link`, and that ends the pairing the offer was
    /// made in. False when a newer link has taken the offer over: then the
    /// "no" is about an offer that is not out any more, and it ends nothing.
    fn decline(&self, link: u64, window: &str) -> bool {
        let mut pairing = locked(&self.pairing);
        if pairing.offering.as_ref().is_none_or(|out| out.link != link) {
            return false;
        }
        pairing.offering = None;
        pairing.end(window);
        true
    }

    /// The device said yes on `link`: hold its token until it is proved. False
    /// when a newer link has taken the offer over, and then nothing is held.
    fn accept(&self, link: u64, accepted: Accepted) -> bool {
        let mut pairing = locked(&self.pairing);
        if pairing.offering.as_ref().is_none_or(|out| out.link != link) {
            return false;
        }
        pairing.offering = None;
        pairing.accepted = Some(accepted);
        true
    }

    /// Stop holding `token` as accepted, if that is the one held.
    fn drop_accepted(&self, token: &Token) {
        let mut pairing = locked(&self.pairing);
        if pairing
            .accepted
            .as_ref()
            .is_some_and(|held| held.token == *token)
        {
            pairing.accepted = None;
        }
    }
}

/// Counts accept errors that follow each other. A listener whose address has
/// gone away, as when the USB link is unplugged, may fail every time (guess:
/// nobody has seen yet what Windows does to `accept` then): after
/// [`MAX_ACCEPT_ERRORS`] it is given up, so the caller can bind again.
#[derive(Default)]
struct AcceptErrors(u32);

impl AcceptErrors {
    /// True when the listener should be given up.
    fn note(&mut self, failed: bool) -> bool {
        self.0 = if failed { self.0 + 1 } else { 0 };
        self.0 >= MAX_ACCEPT_ERRORS
    }
}

/// Run something that may touch a disk without holding up the links. None
/// when it could not be run at all.
async fn off_thread<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Option<T> {
    tokio::task::spawn_blocking(work).await.ok()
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
        let on_loopback = address.ip().to_canonical().is_loopback();
        let shared = Shared {
            rig: settings.rig,
            version: settings.version,
            store: settings.store,
            clock: settings.clock,
            log: settings.log,
            waits: settings.waits,
            serve_own_addresses: settings.serve_own_addresses.unwrap_or(on_loopback),
            media: settings.media,
            next_id: AtomicU64::new(1),
            links: Mutex::default(),
            pairing: Mutex::default(),
            refusals: Mutex::new(Refusals {
                since: Instant::now(),
                said: 0,
                unsaid: 0,
            }),
            reads: Mutex::default(),
            seen: watch::Sender::new((
                0,
                Seen {
                    token: Err("not read yet".to_string()),
                    opening: Err("not read yet".to_string()),
                },
            )),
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

    /// Serve links for as long as the listener works. Returns the error when
    /// accepting has failed [`MAX_ACCEPT_ERRORS`] times in a row: the address
    /// is probably gone, and the caller binds again when it is back. Every
    /// link this listener started is closed before it returns, so that none
    /// lives on next to the new listener's.
    pub async fn run(self) -> io::Error {
        self.run_with(async |listener| listener.accept().await)
            .await
    }

    /// [`Server::run`], with the accepting left to the caller, so a test can
    /// make it fail.
    async fn run_with(
        self,
        accept: impl AsyncFn(&TcpListener) -> io::Result<(TcpStream, SocketAddr)>,
    ) -> io::Error {
        let error = self.accept_links(accept).await;
        self.shared.close_all();
        error
    }

    async fn accept_links(
        &self,
        accept: impl AsyncFn(&TcpListener) -> io::Result<(TcpStream, SocketAddr)>,
    ) -> io::Error {
        let mut errors = AcceptErrors::default();
        loop {
            let accepted = accept(&self.listener).await;
            let give_up = errors.note(accepted.is_err());
            let (stream, peer) = match accepted {
                Ok(link) => link,
                Err(error) if give_up => return error,
                Err(error) => {
                    self.shared
                        .say(&format!("could not accept a link: {error}"));
                    tokio::time::sleep(self.shared.waits.recheck).await;
                    continue;
                }
            };
            let shared = Arc::clone(&self.shared);
            // The device core connects from its own address. A program on
            // this PC connects from one of the PC's, and has no business here.
            if !shared.serve_own_addresses && is_own_address(peer) {
                shared.say_refusal(&format!("refused {peer}: a link from this PC itself"));
                continue;
            }
            let id = shared.number();
            let bell = shared.admit(id, peer.ip().to_canonical());
            tokio::spawn(async move {
                let link = pin!(serve(stream, peer, id, Arc::clone(&bell), &shared));
                let rung = pin!(bell.rung());
                if let Either::Right((why, _)) = select(link, rung).await {
                    shared.say_refusal(&format!("link {peer}: {why}"));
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
    bell: Arc<Bell>,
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
            shared.say_refusal(&format!(
                "refused {peer}: not a WebSocket upgrade for {PATH}"
            ));
            return;
        }
    };
    let mut link = Link {
        socket,
        peer,
        id,
        bell: Arc::clone(&bell),
        shared: Arc::clone(shared),
    };
    match link.authenticate().await {
        Ok(token) => {
            shared.trust(id, bell);
            link.listen(token).await;
        }
        Err(refusal) => link.refuse(refusal).await,
    }
}

/// Why a link is closed before it is trusted.
struct Refusal {
    /// The `code` of the `error` that says so. None closes without a word.
    code: Option<Code>,
    /// For the log. Never holds a token, nor text the other side chose.
    line: String,
    /// The `id` of the frame being answered.
    re: Option<String>,
}

impl Refusal {
    fn new(code: Code, line: impl Into<String>, re: Option<String>) -> Refusal {
        Refusal {
            code: Some(code),
            line: line.into(),
            re,
        }
    }

    fn bad_frame(error: DecodeError) -> Refusal {
        let line = format!("bad frame ({:?})", error.kind());
        Refusal::new(Code::of(&error), line, error.id)
    }

    fn silent(line: &str) -> Refusal {
        Refusal {
            code: None,
            line: line.to_string(),
            re: None,
        }
    }
}

/// The `code` of an `error` the agent sends. PROTOCOL.md lists them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Code {
    BadFrame,
    BadPayload,
    HelloRequired,
    BadHello,
    Unauthorized,
    NotPaired,
    PairingBusy,
    PairingDeclined,
    PairingFailed,
    Unavailable,
}

impl Code {
    /// `bad_payload` when the envelope was fine and the payload did not fit
    /// its type, `bad_frame` for anything wrong with the envelope itself: the
    /// same split the device core makes on the UI link.
    fn of(error: &DecodeError) -> Code {
        match error.kind() {
            ErrorKind::InvalidPayload => Code::BadPayload,
            _ => Code::BadFrame,
        }
    }

    /// As it goes on the wire.
    fn name(self) -> &'static str {
        match self {
            Code::BadFrame => "bad_frame",
            Code::BadPayload => "bad_payload",
            Code::HelloRequired => "hello_required",
            Code::BadHello => "bad_hello",
            Code::Unauthorized => "unauthorized",
            Code::NotPaired => "not_paired",
            Code::PairingBusy => "pairing_busy",
            Code::PairingDeclined => "pairing_declined",
            Code::PairingFailed => "pairing_failed",
            Code::Unavailable => "unavailable",
        }
    }

    /// All a peer that is not trusted is told. What went wrong on this PC,
    /// such as the text of a disk error, stays in the log.
    fn told(self) -> &'static str {
        match self {
            Code::BadFrame => "the frame is not a valid protocol v0 envelope",
            Code::BadPayload => "the payload does not fit the frame's type",
            Code::HelloRequired => "the first frame must be hello",
            Code::BadHello => "the hello must come from a device core, with a version and a nonce",
            Code::Unauthorized => "not authorized",
            Code::NotPaired => "this agent is not paired, and pairing is not open on the PC",
            Code::PairingBusy => "another link is pairing",
            Code::PairingDeclined => "the device declined to pair",
            Code::PairingFailed => "the agent could not finish pairing; its log says why",
            Code::Unavailable => "the agent cannot serve this link right now; its log says why",
        }
    }
}

/// The longest `id` the agent repeats as `re`. A frame's `id` is the sender's
/// to choose, and it would otherwise come back twice in every answer, however
/// long. A longer one is not repeated at all: half an id answers nothing.
pub const MAX_ID_ECHO: usize = 64;

fn echo(id: Option<String>) -> Option<String> {
    id.filter(|id| id.len() <= MAX_ID_ECHO)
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
    bell: Arc<Bell>,
    shared: Arc<Shared>,
}

impl Link {
    /// The first frames of a link: `hello`, pairing when there is no token,
    /// and a proof of the token from each side. Returns the proved token once
    /// the agent's own `hello` has gone out.
    async fn authenticate(&mut self) -> Result<Token, Refusal> {
        let envelope = self.expect_frame("hello").await?;
        let hello_id = Some(envelope.id);
        let Payload::Hello(hello) = envelope.payload else {
            let line = "the first frame was not hello";
            return Err(Refusal::new(Code::HelloRequired, line, hello_id));
        };
        let is_core = hello.role == CORE_ROLE && envelope.from == Source::Device;
        let core_nonce = match hello.nonce.clone() {
            Some(nonce) if is_core && !hello.version.is_empty() => nonce,
            _ => {
                let line = "a hello that is not a device core's, or has no version or nonce";
                return Err(Refusal::new(Code::BadHello, line, hello_id));
            }
        };

        // One deadline for everything the store is asked between the hello
        // and the answer to it, a little less than the device waits.
        let step = self.shared.waits.store;
        let mut by = Instant::now() + step;
        let unreadable = |what: &str, error: &str, re: &Option<String>| {
            let line = format!("could not read {what}: {error}");
            Refusal::new(Code::Unavailable, line, re.clone())
        };
        let seen = self.look(by).await;
        let stored = match &seen.token {
            Ok(stored) => stored.clone(),
            Err(error) => return Err(unreadable("the token", error, &hello_id)),
        };
        // `offered` is set for a token that is not stored yet: the pairing it
        // came from and when it runs out. `asked` is the frame the challenge
        // answers.
        let (token, mut offered, asked) = match (stored, self.shared.accepted()) {
            (Some(token), _) => (token, None, hello_id.clone()),
            (None, Some(held)) => (held.token.clone(), Some(held), hello_id.clone()),
            (None, None) => {
                let (held, answer_id) = self.pair(&seen, &hello_id, by).await?;
                // The press took its own time. From the answer to the
                // challenge is a new step.
                by = Instant::now() + step;
                (held.token.clone(), Some(held), Some(answer_id))
            }
        };
        if let Some(held) = &offered {
            let now = self.look(by).await;
            match (&now.token, &now.opening) {
                // Another link of the device's has stored this very token
                // since the hello: this one proves a stored token, then.
                (Ok(Some(stored)), _) if *stored == token => offered = None,
                (Err(error), _) => return Err(unreadable("the token", error, &asked)),
                (_, Err(error)) => return Err(unreadable("the pairing file", error, &asked)),
                (_, Ok(Some(open))) if open.id == held.window => {}
                // `unpair`, or pairing opened anew, takes back what was offered.
                (_, Ok(_)) => {
                    self.shared.drop_accepted(&token);
                    let line = "the pairing this token was offered in is closed";
                    return Err(Refusal::new(Code::NotPaired, line, asked));
                }
            }
        }

        let agent_nonce = Nonce::from_bytes(&random().map_err(|error| {
            let line = format!("could not make a nonce: {error}");
            Refusal::new(Code::Unavailable, line, asked.clone())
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
                return Err(Refusal::new(Code::Unauthorized, line, asked));
            }
        }

        // From the proof to the hello: a look, perhaps a write, and a look.
        let by = Instant::now() + step * 2 + self.shared.waits.recheck;
        if let Some(held) = offered {
            self.keep(held, &asked, by).await?;
        }
        // The token was read at the hello, and `unpair` may have run since.
        // What is trusted is the token that is stored now. A read that fails
        // says nothing about the token, and is not answered as if it did.
        match self.look(by).await.token {
            Ok(Some(stored)) if stored == token => {}
            Ok(_) => {
                let line = "the token it proved is no longer the stored one";
                return Err(Refusal::new(Code::Unauthorized, line, asked));
            }
            Err(error) => return Err(unreadable("the token", &error, &asked)),
        }
        let answer = Payload::Hello(HelloPayload {
            role: ROLE.to_string(),
            rig: Some(self.shared.rig.clone()),
            version: self.shared.version.clone(),
            nonce: None,
            time_ms: Some(self.shared.clock.now_ms()),
            utc_offset_min: self.shared.clock.utc_offset_min(),
        });
        self.send(answer, hello_id)
            .await
            .ok_or_else(|| Refusal::silent("closed before the answer to hello"))?;
        let version: String = hello.version.chars().take(32).collect();
        self.say(&format!("trusted: device core {version:?}"));
        Ok(token)
    }

    /// What the store holds now, for a step of this link that waits for it.
    async fn look(&self, by: Instant) -> Seen {
        look(Arc::clone(&self.shared), self.peer, by).await
    }

    /// The same look, running by itself, for the places where the link has
    /// to go on reading its socket meanwhile.
    fn start_look(&self, by: Instant) -> JoinHandle<Seen> {
        tokio::spawn(look(Arc::clone(&self.shared), self.peer, by))
    }

    /// Whether what a look found says the link is still paired with `token`.
    fn still_paired(&self, token: &Token, found: Result<Option<Token>, String>) -> bool {
        match found {
            Ok(stored) if stored.as_ref() == Some(token) => true,
            Ok(_) => {
                self.say("closed: the token it proved is no longer the stored one");
                false
            }
            Err(error) => {
                self.say(&format!("closed: could not read the config: {error}"));
                false
            }
        }
    }

    /// Offer a new token, if the person at the PC opened pairing, and return
    /// it, as accepted, with the `id` of the answer when the device says yes.
    /// Nothing is stored here: that waits for the device's proof.
    async fn pair(
        &mut self,
        seen: &Seen,
        hello_id: &Option<String>,
        by: Instant,
    ) -> Result<(Accepted, String), Refusal> {
        let unreadable = |error: &str| {
            let line = format!("could not read the pairing file: {error}");
            Refusal::new(Code::Unavailable, line, hello_id.clone())
        };
        let now = self.shared.clock.now_ms();
        let open = seen.opening.as_ref().map_err(|error| unreadable(error))?;
        let window = open.as_ref().and_then(|open| open.fresh_at(now));
        if let Some(old) = open.as_ref().filter(|open| open.is_past_at(now)) {
            // No new offer is made in it any more, and a file that stays could
            // look fresh again if the PC's clock were set back. An offer that
            // is still out in it, or a token accepted in it, has its own two
            // minutes from when the offer was sent and needs the file until
            // then: whatever ends that offer removes the file.
            if !self.shared.in_use_by_another(&old.id, self.id) {
                remove_pairing(&self.shared, old.id.clone());
            }
        }
        // "No" on the device ends that pairing, also when its file could not
        // be removed.
        let Some(window) = window.filter(|window| !self.shared.has_ended(window)) else {
            let line = "not paired, and pairing is not open";
            return Err(Refusal::new(Code::NotPaired, line, hello_id.clone()));
        };
        let from = self.peer.ip().to_canonical();
        // Decided under the lock: another link may have been offered or have
        // accepted meanwhile.
        if !self.shared.offer(self.id, from, &window, &self.bell) {
            let line = "another link is pairing";
            return Err(Refusal::new(Code::PairingBusy, line, hello_id.clone()));
        }
        self.shared.set_aside(self.id);
        // What was read at the hello may be old by now: another link may have
        // finished pairing since, or the person may have closed pairing. An
        // offer sent then would put a token on the device that pairs nothing.
        let now_seen = self.look(by).await;
        // Its age counts here as it did at the hello: the two minutes may
        // have run out in between, and no offer goes out after them.
        let now = self.shared.clock.now_ms();
        match (&now_seen.token, &now_seen.opening) {
            (Err(error), _) | (_, Err(error)) => return Err(unreadable(error)),
            (Ok(Some(_)), _) => {
                let line = "another link finished pairing first";
                return Err(Refusal::new(Code::PairingBusy, line, hello_id.clone()));
            }
            (Ok(None), Ok(Some(open))) if open.fresh_at(now).as_ref() == Some(&window) => {}
            (Ok(None), Ok(open)) => {
                let unused = |old: &&Opening| !self.shared.in_use_by_another(&old.id, self.id);
                let old = open.as_ref().filter(|open| open.is_past_at(now));
                if let Some(old) = old.filter(unused) {
                    remove_pairing(&self.shared, old.id.clone());
                }
                let line = "pairing was closed on the PC before the offer went out";
                return Err(Refusal::new(Code::NotPaired, line, hello_id.clone()));
            }
        }

        let token = Token::from_bytes(&random().map_err(|error| {
            // `pairing_failed` always ends the pairing it happened in.
            self.shared.end(&window);
            remove_pairing(&self.shared, window.clone());
            let line = format!("could not make a token: {error}");
            Refusal::new(Code::PairingFailed, line, hello_id.clone())
        })?);
        let offer = Payload::PairOffer(PairOfferPayload {
            rig: self.shared.rig.clone(),
            token: token.clone(),
        });
        let offer_id = self
            .send(offer, hello_id.clone())
            .await
            .ok_or_else(|| Refusal::silent("closed before the pairing offer"))?;
        // Everything after this has to fit in the time from here on, however
        // late the answer comes: the press and the proof. It runs from the
        // moment the offer has been sent.
        let until = Instant::now() + self.shared.waits.pairing;
        // Anybody can ask for an offer while pairing is open, as often as
        // they like: these lines share the limit of the refusals.
        self.say_limited("offered to pair; waiting for a press on the device");

        // The press may take two minutes, and `unpair` or a new `pair` may
        // come first: every so often, look whether this is still the pairing.
        // The look runs by itself, so that an answer which comes while the
        // disk is slow is read when it comes, not when the look is done.
        let mut look_at = Instant::now() + self.shared.waits.recheck;
        let mut looking: Option<JoinHandle<Seen>> = None;
        let answer = loop {
            if looking.is_none() && Instant::now() >= look_at {
                looking = Some(self.start_look(Instant::now() + self.shared.waits.store));
            }
            let found = match &mut looking {
                None => match timeout_at(until.min(look_at), self.next_frame()).await {
                    Ok(answer) => break answer,
                    Err(_) if Instant::now() >= until => {
                        remove_pairing(&self.shared, window.clone());
                        return Err(Refusal::silent("no answer to the pairing offer in time"));
                    }
                    Err(_) => continue,
                },
                Some(look) => {
                    let first = {
                        // The look first: a look that is done is acted on
                        // before the next frame, however many are waiting.
                        let frame = pin!(timeout_at(until, self.next_frame()));
                        match select(look, frame).await {
                            Either::Left((found, _)) => Either::Right(found),
                            Either::Right((frame, _)) => Either::Left(frame),
                        }
                    };
                    match first {
                        Either::Left(Ok(answer)) => break answer,
                        Either::Left(Err(_)) => {
                            remove_pairing(&self.shared, window.clone());
                            return Err(Refusal::silent("no answer to the pairing offer in time"));
                        }
                        Either::Right(found) => found.unwrap_or_else(|_| Seen::unread()),
                    }
                }
            };
            looking = None;
            look_at = Instant::now() + self.shared.waits.recheck;
            // Only whether it is still this pairing: its age was judged
            // when the offer was made, and a slow press must not undo it.
            match found.opening {
                Ok(Some(open)) if open.id == window => {}
                Ok(_) => {
                    let line = "pairing was closed on the PC while the offer was out";
                    return Err(Refusal::new(Code::NotPaired, line, hello_id.clone()));
                }
                Err(error) => return Err(unreadable(&error)),
            }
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
                return Err(Refusal::new(Code::Unauthorized, line, asked));
            }
        };
        if !accepted {
            // A "no" on a link whose offer a newer link took over is about an
            // offer that is gone: it gets the answer a late "yes" gets, and
            // the newer link's pairing stays as it is.
            if !self.shared.decline(self.id, &window) {
                let line = "the offer was taken over by a newer link";
                return Err(Refusal::new(Code::Unauthorized, line, asked));
            }
            // Ended in memory already, in case the file stays or the disk hangs.
            let (store, declined) = (Arc::clone(&self.shared.store), window.clone());
            let closing = off_thread(move || store.close_pairing(&declined));
            let problem = match timeout(self.shared.waits.store, closing).await {
                Ok(Some(Ok(()))) => None,
                Ok(Some(Err(error))) => Some(error.to_string()),
                Ok(None) | Err(_) => Some("the disk did not answer in time".to_string()),
            };
            if let Some(problem) = problem {
                self.say(&format!(
                    "the pairing file could not be removed ({problem}); no more offers are made \
                     in this pairing all the same"
                ));
            }
            let line = "the device declined to pair";
            return Err(Refusal::new(Code::PairingDeclined, line, asked));
        }

        let held = Accepted {
            token,
            until,
            window,
        };
        if !self.shared.accept(self.id, held.clone()) {
            let line = "the offer was taken over by a newer link";
            return Err(Refusal::new(Code::Unauthorized, line, asked));
        }
        // The press is in: from here this is a link like any other that has
        // yet to prove a token, counted with them and closed with them.
        self.shared.place(self.id, from, Arc::clone(&self.bell));
        self.say_limited("the device accepted; waiting for it to prove the token");
        Ok((held, envelope.id))
    }

    /// The device has the token: write it down, which also closes pairing.
    async fn keep(
        &mut self,
        held: Accepted,
        asked: &Option<String>,
        by: Instant,
    ) -> Result<(), Refusal> {
        let is_stored = |found: &Result<Option<Token>, String>| matches!(found, Ok(Some(stored)) if *stored == held.token);
        let found = self.look(by).await.token;
        // Another link of the device's has stored this token already.
        // Then there is nothing to store and nothing to be late for.
        if is_stored(&found) {
            self.shared.drop_accepted(&held.token);
            return Ok(());
        }
        // Not knowing is not the same as "not paired": the token stays held,
        // and the device tries again.
        if let Err(error) = found {
            let line = format!("could not read the token: {error}");
            return Err(Refusal::new(Code::Unavailable, line, asked.clone()));
        }
        // A pairing that failed or was declined on another link is over for
        // every link, also for one that holds the token it accepted in it.
        if self.shared.has_ended(&held.window) {
            self.shared.drop_accepted(&held.token);
            let line = "the pairing this token was offered in is over";
            return Err(Refusal::new(Code::NotPaired, line, asked.clone()));
        }
        // The two minutes ran from the offer. They are over for the proof as
        // well, not only for the press.
        if Instant::now() >= held.until {
            // Unless another link's write was under way a moment ago: no write
            // begins after the two minutes, and a look waits for one that has
            // begun. What this look finds is how it ended.
            let found = self.look(by).await.token;
            if is_stored(&found) {
                self.shared.drop_accepted(&held.token);
                return Ok(());
            }
            // Not knowing how that write ended is not "not paired".
            if let Err(error) = found {
                let line = format!("could not read the token: {error}");
                return Err(Refusal::new(Code::Unavailable, line, asked.clone()));
            }
            self.shared.drop_accepted(&held.token);
            let line = "the proof came after the offer's time was up";
            return Err(Refusal::new(Code::NotPaired, line, asked.clone()));
        }
        // The write gets as long as this link will wait for it, and no longer
        // than the offer has left. It runs off this thread and cannot be
        // taken back from here, so it asks, when its turn comes and again
        // right before it changes anything, whether it is still wanted: not
        // after its time, not once the pairing has ended on another link, and
        // not when this link is gone.
        let wait = self.shared.waits.store;
        let by = (Instant::now() + wait).min(by).min(held.until);
        let gone = Arc::new(AtomicBool::new(false));
        let _gone_with_this_link = SetOnDrop(Arc::clone(&gone));
        let wanted = {
            let (shared, window, until) =
                (Arc::clone(&self.shared), held.window.clone(), by.into_std());
            move || {
                std::time::Instant::now() <= until
                    && !gone.load(Ordering::SeqCst)
                    && !shared.has_ended(&window)
            }
        };
        let (store, token, window) = (
            Arc::clone(&self.shared.store),
            held.token.clone(),
            held.window.clone(),
        );
        let writing = off_thread(move || store.keep(&token, &window, &wanted));
        let outcome = timeout_at(by, writing).await;
        // Whatever comes of it, the token is not held any longer.
        self.shared.drop_accepted(&held.token);
        let failed = |shared: &Arc<Shared>, problem: &str| {
            // `pairing_failed` always ends the pairing it happened in: the
            // person opens a new one. No more offers are made in this one,
            // and its file is removed if it is still there.
            shared.end(&held.window);
            remove_pairing(shared, held.window.clone());
            let line = format!("could not store the token: {problem}");
            Err(Refusal::new(Code::PairingFailed, line, asked.clone()))
        };
        match outcome {
            Ok(Some(Ok(()))) => {
                self.say("paired: the device proved the token and it is stored");
                Ok(())
            }
            Ok(Some(Err(KeepError::Failed(error)))) => failed(&self.shared, &error.to_string()),
            // The pairing ended on another link while this write waited.
            Ok(Some(Err(KeepError::NotWanted))) if self.shared.has_ended(&held.window) => {
                let line = "the pairing this token was offered in is over";
                Err(Refusal::new(Code::NotPaired, line, asked.clone()))
            }
            Ok(Some(Err(KeepError::NotWanted))) | Err(_) => {
                failed(&self.shared, "the disk did not answer in time")
            }
            Ok(None) => failed(&self.shared, "the write did not run"),
            Ok(Some(Err(KeepError::WindowClosed))) => {
                let line = "the pairing this token was offered in is closed";
                Err(Refusal::new(Code::NotPaired, line, asked.clone()))
            }
            Ok(Some(Err(KeepError::AlreadyPaired))) => {
                let line = "another token is stored already, and it is not written over";
                Err(Refusal::new(Code::Unauthorized, line, asked.clone()))
            }
        }
    }

    /// A trusted link. The handlers for its messages come with their own
    /// tickets; until then a good frame is read and dropped. A ping goes out
    /// every interval, whatever else is sent or heard, so the other side
    /// always hears something; when one is due and nothing was heard since
    /// the one before, the link is dead and is closed. The token is read
    /// again as often, so that unpairing closes the link. That read runs by
    /// itself: the pings keep their time and the socket is read whatever the
    /// disk does. The PC's time goes out on a rhythm of its own, so a clock
    /// that was corrected or a change of daylight time reaches the device.
    async fn listen(&mut self, token: Token) {
        let every = self.shared.waits.ping;
        // When the device is next told the time. The agent's hello carried
        // it a moment ago, so the first one waits a whole interval.
        let time_every = self.shared.waits.time;
        let mut time_at = Instant::now() + time_every;
        // When the token is read again, and when the next ping goes out.
        // Frames move neither.
        let mut check_at = Instant::now() + every;
        let mut ping_at = check_at;
        let mut unanswered = false;
        let mut looking: Option<JoinHandle<Seen>> = None;
        // Each link has its own view of the player, so each is told once.
        let mut media = self.shared.media.clone();
        // The player is asked only while a trusted link is there to tell.
        let _watching = media.as_ref().map(Media::watch);
        let mut media_at = Instant::now();
        let mut told_media = false;
        let mut told_volume = false;
        // The cover this link was sent last, as `art:<key>`.
        let mut sent_art: Option<String> = None;
        loop {
            if let Some(player) = &mut media {
                if Instant::now() >= media_at {
                    media_at = Instant::now() + self.shared.waits.media;
                    // The PC's volume, whether or not anything plays: what
                    // it is when the link begins, and then each change.
                    let volume = if told_volume {
                        player.volume_news()
                    } else {
                        player.volume_latest()
                    };
                    if let Some(volume) = volume {
                        told_volume = true;
                        let audio = Payload::AudioState(AudioStatePayload { volume });
                        if self.send(audio, None).await.is_none() {
                            break;
                        }
                    }
                    // A new link is told what plays already; after that,
                    // only what is new.
                    let state = if told_media {
                        player.news()
                    } else {
                        told_media = true;
                        player.latest(self.shared.clock.now_ms())
                    };
                    if let Some(mut state) = state {
                        // A cover this link has not got goes first, in pieces.
                        // One that is gone again by now is not named.
                        if state.art_url.is_some() && state.art_url != sent_art {
                            let cover = state.art_url.as_deref().and_then(|url| player.art(url));
                            let mut sent = cover.is_some();
                            for piece in cover.iter().flat_map(|cover| cover.pieces()) {
                                sent = self.send(Payload::MediaArt(piece), None).await.is_some();
                                if !sent {
                                    break;
                                }
                            }
                            if cover.is_some() && !sent {
                                break;
                            }
                            match cover {
                                Some(_) => sent_art = state.art_url.clone(),
                                None => state.art_url = None,
                            }
                        }
                        if self.send(Payload::MediaState(state), None).await.is_none() {
                            break;
                        }
                    }
                }
            }
            if looking.is_none() && Instant::now() >= check_at {
                check_at = Instant::now() + every;
                looking = Some(self.start_look(Instant::now() + every));
            }
            if Instant::now() >= ping_at {
                if unanswered {
                    self.say("no answer to a ping");
                    break;
                }
                unanswered = true;
                ping_at = Instant::now() + every;
                let ping = self.socket.send(Message::Ping(Vec::new().into()));
                if !matches!(timeout(self.shared.waits.send, ping).await, Ok(Ok(()))) {
                    break;
                }
            }
            if Instant::now() >= time_at {
                time_at = Instant::now() + time_every;
                // The clock and the offset are read now, not when the link
                // began. A device that does not read it is closed, as with
                // any other frame.
                let now = Payload::TimeNow(TimeNowPayload {
                    time_ms: self.shared.clock.now_ms(),
                    utc_offset_min: self.shared.clock.utc_offset_min(),
                    rough: false,
                });
                if self.send(now, None).await.is_none() {
                    break;
                }
            }
            // Whatever is due first ends the wait for a frame.
            let due = match media {
                Some(_) => ping_at.min(time_at).min(media_at),
                None => ping_at.min(time_at),
            };
            let heard = match &mut looking {
                None => timeout_at(check_at.min(due), self.next_message()).await,
                Some(look) => {
                    let first = {
                        // The look first: a link that never stops sending
                        // must not keep the agent from seeing what it found.
                        let message = pin!(timeout_at(due, self.next_message()));
                        match select(look, message).await {
                            Either::Left((found, _)) => Either::Right(found),
                            Either::Right((heard, _)) => Either::Left(heard),
                        }
                    };
                    match first {
                        Either::Left(heard) => heard,
                        Either::Right(found) => {
                            looking = None;
                            let found = found.unwrap_or_else(|_| Seen::unread());
                            if !self.still_paired(&token, found.token) {
                                return;
                            }
                            continue;
                        }
                    }
                }
            };
            let heard = match heard {
                Ok(Some(heard)) => heard,
                Ok(None) => break,
                Err(_) => continue,
            };
            unanswered = false;
            let Heard::Frame(frame) = heard else {
                continue;
            };
            match Envelope::decode(&frame) {
                Ok(Envelope {
                    id,
                    payload: Payload::MediaCommand(command),
                    ..
                }) => {
                    let refused = match &media {
                        // The player gets as long as a frame does. A command
                        // that is still under way then may yet be done.
                        Some(player) => {
                            match timeout(self.shared.waits.send, player.order(command)).await {
                                Ok(Ok(done)) => done.err(),
                                Ok(Err(_)) => {
                                    Some(Refused::Failed("the media thread has stopped".into()))
                                }
                                Err(_) => Some(Refused::Failed(
                                    "the player did not answer in time".into(),
                                )),
                            }
                        }
                        None => Some(Refused::NoPlayer),
                    };
                    if let Some(refused) = refused {
                        let message = match &refused {
                            Refused::NoPlayer => "nothing is playing on this PC".to_string(),
                            Refused::Unsupported => "the player does not offer that".to_string(),
                            Refused::Failed(why) => why.clone(),
                        };
                        let payload = Payload::Error(ErrorPayload {
                            code: refused.code().to_string(),
                            message,
                            re: None,
                        });
                        if self.send(payload, Some(id)).await.is_none() {
                            break;
                        }
                    } else {
                        // Look for the new state now, not a quarter second on.
                        media_at = Instant::now();
                    }
                }
                Ok(envelope) => {
                    if let Some(name) = envelope.unknown_type() {
                        let name: String = name.chars().take(48).collect();
                        let line = format!("ignored a frame of unknown type {name:?}");
                        self.shared
                            .say_refusal(&format!("link {}: {line}", self.peer));
                    }
                }
                Err(error) => {
                    self.shared.say_refusal(&format!(
                        "link {}: bad frame ({:?})",
                        self.peer,
                        error.kind()
                    ));
                    // The frame's own words are not sent back: what it said
                    // was wrong is enough, and an answer stays small.
                    let payload = Payload::Error(ErrorPayload {
                        code: Code::of(&error).name().to_string(),
                        message: format!("{:?}", error.kind()),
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
        self.shared
            .say_refusal(&format!("link {}: refused: {}", self.peer, refusal.line));
        if let Some(code) = refusal.code {
            let payload = Payload::Error(ErrorPayload {
                code: code.name().to_string(),
                message: code.told().to_string(),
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
        let _ = timeout(self.shared.waits.send, self.socket.close(Some(close))).await;
    }

    /// Send one message and return its `id`, or none when the link is gone
    /// or the other side has stopped reading. `re` is the `id` of the frame
    /// this answers, and this is the one place that decides whether it is
    /// repeated: in the envelope, and for an `error` in the payload as well.
    async fn send(&mut self, payload: Payload, re: Option<String>) -> Option<String> {
        let re = echo(re);
        let payload = match payload {
            Payload::Error(error) => Payload::Error(ErrorPayload {
                re: re.clone(),
                ..error
            }),
            other => other,
        };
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
        let sending = self.socket.send(Message::text(text));
        match timeout(self.shared.waits.send, sending).await {
            Ok(sent) => sent.ok()?,
            Err(_) => {
                self.say("could not send a frame in time: the other side is not reading");
                return None;
            }
        }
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

    /// A line the other side can cause as often as it likes.
    fn say_limited(&self, line: &str) {
        self.shared
            .say_refusal(&format!("link {}: {line}", self.peer));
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
