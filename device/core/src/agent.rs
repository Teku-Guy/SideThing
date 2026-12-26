//! The core's link to one agent: it connects, proves the shared token, pairs
//! when the person at the device says so, and connects again when the link
//! ends. The rules are in PROTOCOL.md, "Auth and pairing". On a trusted link
//! the agent's `time.now` sets the clock (PROTOCOL.md, "Time").
//!
//! While a link is open its socket is always being read, except while a frame
//! is going out. Work on the disk runs on another thread, and what waits for
//! it reads the socket at the same time. Every wait has a deadline, except the
//! one for the first random bytes: that goes on, in rounds of 5 seconds, until
//! they are there.
//!
//! A token is never logged. What an agent says is cut and escaped before it is.

use std::fmt;
use std::future::Future;
use std::io;
use std::net::SocketAddr;
use std::pin::pin;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use tokio::io::{AsyncRead, AsyncWrite};
use tokio::net::TcpStream;
use tokio::task::{spawn_blocking, JoinHandle};
use tokio::time::{sleep, sleep_until, timeout, timeout_at, Instant};
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{client_async_with_config, WebSocketStream};

use sidething_protocol::{
    proof, AgentLinkState, AttentionReason, AuthChallengePayload, AuthProofPayload, Envelope,
    ErrorKind, ErrorPayload, HelloPayload, Nonce, PairAnswerPayload, PairOfferPayload, Payload,
    Prover, Source, Token,
};

use crate::clock::SetClock;
use crate::hub::{is_cover_key, quoted, Hub, COVER_MAX_BYTES};
use crate::note;
use crate::tokens::{TokenStore, Tokens};
use sidething_protocol::MediaArtPayload;

/// The TCP connect and the WebSocket upgrade together.
const CONNECT_WAIT: Duration = Duration::from_secs(5);
/// The agent's answer to `hello` and to `pair.answer`.
const ANSWER_WAIT: Duration = Duration::from_secs(5);
/// The agent's `hello` after `auth.proof`: it may be writing the token.
const TRUST_WAIT: Duration = Duration::from_secs(10);
/// How long the person has to answer an offer.
const OFFER_WAIT: Duration = Duration::from_secs(120);
/// The agent counts the same time from a moment earlier and closes the link
/// without a word, so a close this shortly before the end is the end.
const OFFER_END: Duration = Duration::from_secs(2);
/// A trusted link that is silent for this long is dead.
const SILENCE: Duration = Duration::from_secs(45);
/// One frame going out. An agent that stops reading is given up after this.
const SEND_WAIT: Duration = Duration::from_secs(5);
/// How long a link waits for the token file.
const DISK_WAIT: Duration = Duration::from_secs(5);

/// The wait before the next try: this long after a link that was trusted,
/// doubling up to [`BACKOFF_MAX`].
const BACKOFF_FIRST: Duration = Duration::from_secs(1);
const BACKOFF_MAX: Duration = Duration::from_secs(30);

/// How long the person is not asked again after an offer that came to nothing
/// on the device: this long the first time, doubling up to [`HOLD_MAX`].
const HOLD_FIRST: Duration = Duration::from_secs(60);
const HOLD_MAX: Duration = Duration::from_secs(15 * 60);

/// The largest frame an agent may send.
const MAX_FRAME_BYTES: usize = 64 * 1024;

/// The longest `id` that is repeated as the `re` of an `error`.
const MAX_ID_ECHO: usize = 64;

/// Log lines about one agent in one minute. The rest are counted.
const LINES_PER_MINUTE: u32 = 10;

const NOT_PAIRED: AgentLinkState = attention(AttentionReason::NotPaired);
const PAIRED_ELSEWHERE: AgentLinkState = attention(AttentionReason::PairedElsewhere);
const UNAVAILABLE: AgentLinkState = attention(AttentionReason::AgentUnavailable);
const PAIRING_FAILED: AgentLinkState = attention(AttentionReason::PairingFailed);
const DEVICE_STORAGE: AgentLinkState = attention(AttentionReason::DeviceStorage);

const fn attention(reason: AttentionReason) -> AgentLinkState {
    AgentLinkState::Attention { reason }
}

/// How the core reaches an agent. A test puts a stream in memory in its place.
pub trait Dial: Send + 'static {
    /// The open stream.
    type Io: AsyncRead + AsyncWrite + Unpin + Send;
    /// The address, for the request.
    fn address(&self) -> SocketAddr;
    /// Connect. The caller sets the deadline.
    fn dial(&self) -> impl Future<Output = io::Result<Self::Io>> + Send;
}

/// An agent at this address.
#[derive(Debug, Clone, Copy)]
pub struct Tcp(
    /// Where it listens.
    pub SocketAddr,
);

impl Dial for Tcp {
    type Io = TcpStream;

    fn address(&self) -> SocketAddr {
        self.0
    }

    async fn dial(&self) -> io::Result<TcpStream> {
        let stream = TcpStream::connect(self.0).await?;
        // Frames are small and each one is waited for.
        stream.set_nodelay(true)?;
        Ok(stream)
    }
}

/// The link to one agent, over as many connections as it takes.
pub struct AgentLink<D> {
    rig: String,
    dial: D,
    hub: Arc<Hub>,
    clock: Arc<dyn SetClock>,
    keeper: Keeper,
    log: Log,
    hold: HoldBack,
    /// Where random bytes come from. A test puts a source that waits here.
    random: fn() -> io::Result<[u8; 32]>,
    /// The number of the next frame. Its `id` is made from it.
    next: u64,
    /// The cover picture that is arriving in pieces, if one is.
    cover: Option<Arriving>,
}

/// A cover of which some pieces have come.
struct Arriving {
    key: String,
    mime: String,
    parts: u32,
    /// The piece that has to come next.
    next: u32,
    bytes: Vec<u8>,
}

/// Standard base64 with padding, as bytes. None for anything else.
fn from_base64(text: &str) -> Option<Vec<u8>> {
    let text = text.as_bytes();
    if !text.len().is_multiple_of(4) {
        return None;
    }
    let value = |letter: u8| match letter {
        b'A'..=b'Z' => Some(u32::from(letter - b'A')),
        b'a'..=b'z' => Some(u32::from(letter - b'a') + 26),
        b'0'..=b'9' => Some(u32::from(letter - b'0') + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    };
    let mut bytes = Vec::with_capacity(text.len() / 4 * 3);
    let last = text.len() / 4;
    for (index, four) in text.chunks(4).enumerate() {
        // Padding only at the very end, one or two of it.
        let pad = four
            .iter()
            .rev()
            .take_while(|&&letter| letter == b'=')
            .count();
        if pad > 2 || (pad > 0 && index + 1 != last) {
            return None;
        }
        let mut all = 0u32;
        for &letter in &four[..4 - pad] {
            all = all << 6 | value(letter)?;
        }
        all <<= 6 * pad;
        bytes.extend_from_slice(&all.to_be_bytes()[1..4 - pad]);
    }
    Some(bytes)
}

/// How one try ended.
struct Ended {
    /// Whether the link was trusted before it ended.
    trusted: bool,
    show: AgentLinkState,
}

/// Why a login stopped, as what the person is shown.
type Login<T> = Result<T, AgentLinkState>;

impl<D: Dial> AgentLink<D> {
    /// The link to the agent the config calls `rig`, which is also what the
    /// hub and the token store know it by.
    pub fn new(
        rig: String,
        dial: D,
        hub: Arc<Hub>,
        clock: Arc<dyn SetClock>,
        tokens: Arc<TokenStore>,
    ) -> Self {
        Self {
            keeper: Keeper::new(tokens, rig.clone()),
            log: Log::new(&rig),
            hold: HoldBack::new(),
            rig,
            dial,
            hub,
            clock,
            random,
            next: 1,
            cover: None,
        }
    }

    /// Connect, and connect again for ever. Never returns.
    pub async fn run(mut self) {
        self.wait_for_random().await;
        let mut backoff = BACKOFF_FIRST;
        loop {
            let ended = self.attempt().await;
            self.show(ended.show);
            if ended.trusted {
                backoff = BACKOFF_FIRST;
            }
            sleep(backoff).await;
            backoff = (backoff * 2).min(BACKOFF_MAX);
        }
    }

    /// Early after power-on Linux can hold up whoever asks for random bytes
    /// until it has gathered some. That happens here, once and off the
    /// runtime's thread; after it no request for them waits. The one request
    /// is waited for again and again, and the UI is told `offline` meanwhile.
    async fn wait_for_random(&mut self) {
        let mut first = spawn_blocking(self.random);
        while timeout(CONNECT_WAIT, &mut first).await.is_err() {
            self.log.say(format_args!("waiting for random bytes"));
            self.show(AgentLinkState::Offline);
        }
    }

    fn show(&self, state: AgentLinkState) {
        self.hub.set_agent(&self.rig, state);
    }

    /// [`Self::stop`], and do not ask the person again for a while.
    fn hold_back<T>(&mut self, show: AgentLinkState, why: fmt::Arguments<'_>) -> Login<T> {
        self.hold.start();
        self.stop(show, why)
    }

    /// Log why a login stops, and say what the person is shown.
    fn stop<T>(&mut self, show: AgentLinkState, why: fmt::Arguments<'_>) -> Login<T> {
        self.log.say(why);
        Err(show)
    }

    /// One connection, from the connect to its end.
    async fn attempt(&mut self) -> Ended {
        let untrusted = |show| Ended {
            trusted: false,
            show,
        };
        match self.keeper.settle().await {
            // PROTOCOL.md: `device_storage` stays through `not_paired`, so it
            // has to go when the file can be read and written after all.
            Ok(()) if self.hub.agent_state(&self.rig) == Some(DEVICE_STORAGE) => {
                self.show(AgentLinkState::Offline);
            }
            Ok(()) => {}
            Err(problem) => self.log.say(format_args!("{problem}")),
        }
        // Without knowing what it holds, the core cannot tell this PC from
        // another one. What could not be written does not stop it.
        if self.keeper.held.is_none() {
            return untrusted(DEVICE_STORAGE);
        }
        let mut socket = match timeout(CONNECT_WAIT, self.connect()).await {
            Ok(Ok(socket)) => socket,
            Ok(Err(problem)) => {
                let problem = quoted(&problem);
                self.log.say(format_args!("cannot connect: {problem}"));
                return untrusted(AgentLinkState::Offline);
            }
            Err(_) => {
                self.log.say(format_args!("cannot connect: no answer"));
                return untrusted(AgentLinkState::Offline);
            }
        };
        if let Err(show) = self.log_in(&mut socket).await {
            return untrusted(show);
        }
        self.show(AgentLinkState::Online);
        self.listen(&mut socket).await;
        Ended {
            trusted: true,
            show: AgentLinkState::Offline,
        }
    }

    async fn connect(&self) -> Result<Socket<D::Io>, String> {
        let stream = self.dial.dial().await;
        let stream = stream.map_err(|error| error.to_string())?;
        // Small buffers: the frames are small and the core's memory is counted.
        let config = WebSocketConfig::default()
            .read_buffer_size(4 * 1024)
            .write_buffer_size(4 * 1024)
            .max_write_buffer_size(4 * MAX_FRAME_BYTES)
            .max_message_size(Some(MAX_FRAME_BYTES))
            .max_frame_size(Some(MAX_FRAME_BYTES));
        // A request made from an address carries no `Origin`.
        let url = format!("ws://{}/ws", self.dial.address());
        let upgraded = client_async_with_config(url, stream, Some(config)).await;
        let (socket, _response) = upgraded.map_err(|error| error.to_string())?;
        Ok(Socket(socket))
    }

    /// From the core's `hello` to the agent's. After it the link is trusted,
    /// the clock is set and the token that was proved is the stored one.
    async fn log_in(&mut self, socket: &mut Socket<D::Io>) -> Login<()> {
        let nonce = match (self.random)() {
            Ok(bytes) => Nonce::from_bytes(&bytes),
            Err(error) => {
                return self.stop(AgentLinkState::Offline, format_args!("no nonce: {error}"))
            }
        };
        let hello = Payload::Hello(HelloPayload {
            role: "core".to_owned(),
            rig: None,
            version: env!("CARGO_PKG_VERSION").to_owned(),
            nonce: Some(nonce.clone()),
            time_ms: None,
            utc_offset_min: None,
        });
        let hello_id = self.send(socket, hello, None).await?;

        let first = self.expect(socket, ANSWER_WAIT, "answer to hello").await?;
        let to_hello = first.re.as_deref() == Some(hello_id.as_str());
        let (challenge, challenge_id) = match first.payload {
            Payload::AuthChallenge(challenge) if to_hello => (challenge, first.id),
            Payload::PairOffer(offer) if to_hello => {
                let answer_id = self.pair(socket, offer, first.id).await?;
                let next = self.expect(socket, ANSWER_WAIT, "challenge").await?;
                let to_answer = next.re.as_deref() == Some(answer_id.as_str());
                match next.payload {
                    Payload::AuthChallenge(challenge) if to_answer => (challenge, next.id),
                    other => return self.out_of_turn(&other),
                }
            }
            other => return self.out_of_turn(&other),
        };

        let (token, was_pending) = match self.keeper.which(&nonce, &challenge) {
            Some(found) => found,
            None => {
                self.keeper.drop_pending();
                let why = "it does not hold this device's token: run `side-agent-setup unpair` \
                           and then `pair` on the PC";
                return self.stop(PAIRED_ELSEWHERE, format_args!("{why}"));
            }
        };
        let ours = proof(&token, Prover::Core, &nonce, &challenge.nonce);
        let ours = Payload::AuthProof(AuthProofPayload { proof: ours });
        self.send(socket, ours, Some(challenge_id)).await?;

        let answer = self.expect(socket, TRUST_WAIT, "hello").await?;
        let to_hello = answer.re.as_deref() == Some(hello_id.as_str());
        let hello = match answer.payload {
            Payload::Hello(hello) if to_hello && hello.role == "agent" => hello,
            other => return self.out_of_turn(&other),
        };
        self.keeper.proved(was_pending);
        self.hold = HoldBack::new();
        if let Some(time_ms) = hello.time_ms {
            self.set_clock(time_ms, hello.utc_offset_min);
        }
        let named = hello.rig.as_deref().unwrap_or_default();
        self.log.say(format_args!(
            "trusted, agent version \"{}\"",
            quoted(&hello.version)
        ));
        if named != self.rig {
            self.log.say(format_args!(
                "it calls itself \"{}\", not what the config calls it",
                quoted(named)
            ));
        }
        Ok(())
    }

    /// Ask the person about an offer. On a yes the token is on the disk as
    /// pending before the agent hears of it. Returns the `id` of the answer.
    async fn pair(
        &mut self,
        socket: &mut Socket<D::Io>,
        offer: PairOfferPayload,
        offer_id: String,
    ) -> Login<String> {
        let until = Instant::now() + OFFER_WAIT;
        // The agent makes an offer only when it holds no token.
        self.keeper.drop_pending();
        if self.hold.is_on() {
            return self.stop(
                NOT_PAIRED,
                format_args!("it offers to pair; too soon to ask again"),
            );
        }
        let replaces = self.keeper.holds_stored();
        let mut choice = self.hub.ask_to_pair(&self.rig, replaces);
        self.log.say(format_args!("it offers to pair; asking"));
        let accepted = tokio::select! {
            biased;
            () = sleep_until(until) => {
                return self.hold_back(NOT_PAIRED, format_args!("nobody answered the offer"));
            }
            choice = &mut choice => choice.unwrap_or(false),
            frame = socket.next_frame() => {
                if frame.is_none() && Instant::now() + OFFER_END >= until {
                    return self.hold_back(NOT_PAIRED, format_args!("nobody answered the offer"));
                }
                return self.interrupted(frame);
            }
        };
        if !accepted {
            self.log.say(format_args!("declined on the device"));
            self.hold.start();
            self.show(NOT_PAIRED);
            let answer = Payload::PairAnswer(PairAnswerPayload { accepted });
            // It says `pairing_declined`. Whatever it says, and also when the
            // no does not reach it, nothing is paired.
            if self.send(socket, answer, Some(offer_id)).await.is_ok() {
                let _ = self.expect(socket, ANSWER_WAIT, "answer to a no").await;
            }
            return Err(NOT_PAIRED);
        }

        self.log.say(format_args!("accepted on the device"));
        self.show(AgentLinkState::Connecting);
        let by = until.min(Instant::now() + DISK_WAIT);
        let saved = {
            let saving = pin!(timeout_at(by, self.keeper.save_pending(offer.token)));
            tokio::select! {
                biased;
                saved = saving => Ok(saved),
                frame = socket.next_frame() => Err(frame),
            }
        };
        match saved {
            Ok(Ok(Ok(()))) => {}
            Ok(Ok(Err(problem))) => {
                return self.hold_back(DEVICE_STORAGE, format_args!("not paired: {problem}"));
            }
            Ok(Err(_)) => {
                let why = "not paired: the disk did not answer in time";
                return self.hold_back(DEVICE_STORAGE, format_args!("{why}"));
            }
            Err(frame) => return self.interrupted(frame),
        }
        let answer = Payload::PairAnswer(PairAnswerPayload { accepted });
        self.send(socket, answer, Some(offer_id)).await
    }

    /// Take the PC's time, and let the hub tell the UIs and save it.
    fn set_clock(&self, time_ms: u64, utc_offset_min: Option<i32>) {
        self.clock.set(time_ms, utc_offset_min);
        self.hub.clock_was_set();
    }

    /// A trusted link, until it ends.
    async fn listen(&mut self, socket: &mut Socket<D::Io>) {
        self.keeper.save_soon();
        let mut dead_at = Instant::now() + SILENCE;
        let mut orders = self.hub.media_orders();
        loop {
            // In this order: an agent that never stops sending must not keep
            // the core from seeing the other two.
            let heard = tokio::select! {
                biased;
                saved = self.keeper.finish(), if self.keeper.running.is_some() => {
                    match saved {
                        Ok(()) => self.keeper.save_soon(),
                        // Tried again before the next link. Until then the
                        // file still holds the token as pending, which is as
                        // good: the next link settles it again.
                        Err(problem) => self.log.say(format_args!("{problem}")),
                    }
                    continue;
                }
                () = sleep_until(dead_at) => {
                    self.log.say(format_args!("nothing was heard for too long"));
                    return;
                }
                order = orders.recv() => {
                    // One for another PC, or a gap after many at once, is
                    // not this link's to send.
                    if let Ok((rig, command)) = order {
                        if rig == self.rig {
                            let command = Payload::MediaCommand(command);
                            if self.send(socket, command, None).await.is_err() {
                                return;
                            }
                        }
                    }
                    continue;
                }
                heard = socket.next() => heard,
            };
            let Some(heard) = heard else {
                self.log.say(format_args!("the link ended"));
                return;
            };
            dead_at = Instant::now() + SILENCE;
            let Heard::Frame(frame) = heard else { continue };
            match Envelope::decode(&frame) {
                Ok(Envelope {
                    payload: Payload::TimeNow(now),
                    ..
                }) => match now.rough {
                    false => self.set_clock(now.time_ms, now.utc_offset_min),
                    // PROTOCOL.md: an agent never sends it. A time that is
                    // not sure is not one to set a clock from.
                    true => self.log.say(format_args!("ignored a rough \"time.now\"")),
                },
                Ok(Envelope {
                    payload: Payload::MediaState(state),
                    ..
                }) => self.hub.media_from(&self.rig, state),
                Ok(Envelope {
                    payload: Payload::AudioState(audio),
                    ..
                }) => self.hub.audio_from(&self.rig, audio),
                Ok(Envelope {
                    payload: Payload::MediaArt(piece),
                    ..
                }) => self.take_cover_piece(piece),
                // A command the agent could not do. The UI is not told yet.
                Ok(Envelope {
                    payload: Payload::Error(error),
                    ..
                }) => {
                    let code = quoted(&error.code);
                    self.log.say(format_args!("the agent answered \"{code}\""));
                }
                // The other messages an agent sends come with their own tickets.
                Ok(envelope) => {
                    let kind = envelope.kind();
                    let kind = quoted(kind.as_str());
                    self.log.say(format_args!("ignored a \"{kind}\" frame"));
                }
                Err(failure) => {
                    let kind = failure.kind();
                    self.log.say(format_args!("a bad frame: {kind:?}"));
                    let code = match kind {
                        ErrorKind::InvalidPayload => "bad_payload",
                        _ => "bad_frame",
                    };
                    let re = failure.id.filter(|id| id.len() <= MAX_ID_ECHO);
                    let answer = Payload::Error(ErrorPayload {
                        code: code.to_owned(),
                        message: format!("{kind:?}"),
                        re: re.clone(),
                    });
                    if self.send(socket, answer, re).await.is_err() {
                        return;
                    }
                }
            }
        }
    }

    /// One piece of a cover. Pieces come in order, from 0; anything else
    /// drops the picture, and the state that names it then shows none.
    fn take_cover_piece(&mut self, piece: MediaArtPayload) {
        const MAX_PARTS: u32 = 16;
        if piece.part == 0 {
            self.cover = Some(Arriving {
                key: piece.key.clone(),
                mime: piece.mime.clone(),
                parts: piece.parts,
                next: 0,
                bytes: Vec::new(),
            });
        }
        let fits = |cover: &Arriving| {
            cover.key == piece.key
                && cover.parts == piece.parts
                && cover.next == piece.part
                && (1..=MAX_PARTS).contains(&piece.parts)
                && piece.part < piece.parts
                && is_cover_key(&piece.key)
        };
        let Some(mut cover) = self.cover.take().filter(fits) else {
            self.log
                .say(format_args!("dropped a cover that came out of order"));
            return;
        };
        match from_base64(&piece.data) {
            Some(bytes) if cover.bytes.len() + bytes.len() <= COVER_MAX_BYTES => {
                cover.bytes.extend_from_slice(&bytes);
            }
            _ => {
                self.log.say(format_args!(
                    "dropped a cover that is too large or not base64"
                ));
                return;
            }
        }
        cover.next += 1;
        if cover.next == cover.parts {
            self.hub
                .keep_cover(&self.rig, &cover.key, &cover.mime, cover.bytes);
        } else {
            self.cover = Some(cover);
        }
    }

    /// Send one frame and return its `id`.
    async fn send(
        &mut self,
        socket: &mut Socket<D::Io>,
        payload: Payload,
        re: Option<String>,
    ) -> Login<String> {
        let id = format!("c{}", self.next);
        self.next += 1;
        let mut frame = Envelope::new(id.clone(), self.clock.unix_ms(), Source::Device, payload);
        frame.re = re;
        let text = match frame.encode() {
            Ok(text) => text,
            Err(error) => {
                return self.stop(AgentLinkState::Offline, format_args!("no frame: {error}"))
            }
        };
        match timeout(SEND_WAIT, socket.0.send(Message::text(text))).await {
            Ok(Ok(())) => Ok(id),
            _ => self.stop(AgentLinkState::Offline, format_args!("it stopped reading")),
        }
    }

    /// The next frame of a link that is not trusted. An `error` ends the login.
    async fn expect(
        &mut self,
        socket: &mut Socket<D::Io>,
        wait: Duration,
        what: &str,
    ) -> Login<Envelope> {
        match timeout(wait, socket.next_frame()).await {
            Ok(Some(frame)) => self.read(&frame),
            Ok(None) => self.stop(
                AgentLinkState::Offline,
                format_args!("closed before its {what}"),
            ),
            Err(_) => self.stop(
                AgentLinkState::Offline,
                format_args!("no {what} came in time"),
            ),
        }
    }

    fn read(&mut self, frame: &str) -> Login<Envelope> {
        match Envelope::decode(frame) {
            Err(failure) => {
                let kind = failure.kind();
                self.stop(
                    AgentLinkState::Offline,
                    format_args!("not a working agent: {kind:?}"),
                )
            }
            Ok(envelope) if !matches!(envelope.from, Source::Agent(_)) => self.stop(
                AgentLinkState::Offline,
                format_args!("not a working agent: a frame that is not from an agent"),
            ),
            Ok(envelope) => match &envelope.payload {
                Payload::Error(error) => self.refused(error),
                _ => Ok(envelope),
            },
        }
    }

    /// A frame came, or the link closed, while the core waited for something
    /// on its own side. No frame but an `error` is allowed then.
    fn interrupted<T>(&mut self, frame: Option<String>) -> Login<T> {
        match frame {
            None => self.stop(
                AgentLinkState::Offline,
                format_args!("closed while pairing"),
            ),
            Some(frame) => {
                let envelope = self.read(&frame)?;
                self.out_of_turn(&envelope.payload)
            }
        }
    }

    fn out_of_turn<T>(&mut self, payload: &Payload) -> Login<T> {
        let kind = payload.message_type();
        let kind = quoted(kind.as_str());
        self.stop(
            AgentLinkState::Offline,
            format_args!("not a working agent: a \"{kind}\" frame out of turn"),
        )
    }

    fn refused<T>(&mut self, error: &ErrorPayload) -> Login<T> {
        let show = match error.code.as_str() {
            "not_paired" => {
                self.keeper.drop_pending();
                NOT_PAIRED
            }
            "pairing_declined" => NOT_PAIRED,
            "unavailable" => UNAVAILABLE,
            "pairing_failed" => PAIRING_FAILED,
            _ => AgentLinkState::Offline,
        };
        let code = quoted(&error.code);
        self.stop(show, format_args!("it refused: {code}"))
    }
}

/// Keeps an agent that offers to pair again and again from asking the person
/// each time. In memory only.
struct HoldBack {
    until: Option<Instant>,
    /// How long the next one lasts.
    next: Duration,
}

impl HoldBack {
    fn new() -> Self {
        Self {
            until: None,
            next: HOLD_FIRST,
        }
    }

    fn start(&mut self) {
        self.until = Some(Instant::now() + self.next);
        self.next = (self.next * 2).min(HOLD_MAX);
    }

    fn is_on(&self) -> bool {
        self.until.is_some_and(|until| Instant::now() < until)
    }
}

/// What came in on a link.
enum Heard {
    Frame(String),
    /// A ping or a pong: the other side is there. The WebSocket layer answers
    /// a ping by itself, the next time the socket is read.
    Life,
}

struct Socket<S>(WebSocketStream<S>);

impl<S: AsyncRead + AsyncWrite + Unpin> Socket<S> {
    /// What comes next, or `None` when the link has closed or broken. Nothing
    /// is lost when this is dropped before it is done.
    async fn next(&mut self) -> Option<Heard> {
        match self.0.next().await? {
            Ok(Message::Text(text)) => Some(Heard::Frame(text.as_str().to_owned())),
            // Frames are text. This one is read as text that is not JSON.
            Ok(Message::Binary(_)) => Some(Heard::Frame(String::new())),
            Ok(Message::Ping(_) | Message::Pong(_) | Message::Frame(_)) => Some(Heard::Life),
            Ok(Message::Close(_)) | Err(_) => None,
        }
    }

    async fn next_frame(&mut self) -> Option<String> {
        loop {
            if let Heard::Frame(frame) = self.next().await? {
                return Some(frame);
            }
        }
    }
}

/// The tokens of one agent. What is in memory is what counts; the file
/// follows. The one exception is a token the person has just accepted: it
/// counts only once it is in the file.
///
/// At most one piece of work is on the disk's thread at a time, so a disk that
/// hangs does not collect threads.
struct Keeper {
    store: Arc<TokenStore>,
    rig: String,
    /// `None` until the file has been read.
    held: Option<Tokens>,
    /// What the file is known to hold for this agent. `None` while a write is
    /// under way and after one that failed or was given up.
    on_disk: Option<Tokens>,
    running: Option<JoinHandle<Done>>,
}

/// What a piece of work on the disk came to.
enum Done {
    Read(Result<Tokens, String>),
    Wrote(Result<Tokens, String>),
}

/// Clears its flag when it goes, also when the future it is in is dropped.
struct WantedWhileAlive(Arc<AtomicBool>);

impl Drop for WantedWhileAlive {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

impl Keeper {
    fn new(store: Arc<TokenStore>, rig: String) -> Self {
        Self {
            store,
            rig,
            held: None,
            on_disk: None,
            running: None,
        }
    }

    /// Make memory and file agree: read the file the first time, and write
    /// what an earlier write did not get done.
    async fn settle(&mut self) -> Result<(), String> {
        let work = async {
            // How older work ended does not matter: what it left undone is
            // done now.
            let _ = self.finish().await;
            if self.held.is_none() {
                let (store, rig) = (Arc::clone(&self.store), self.rig.clone());
                self.running = Some(spawn_blocking(move || Done::Read(store.read(&rig))));
                self.finish().await?;
            }
            self.save_soon();
            self.finish().await
        };
        timeout(DISK_WAIT, work)
            .await
            .unwrap_or_else(|_| Err("the token file did not answer in time".to_owned()))
    }

    /// Wait for the work that is under way, if any. Dropping this before it is
    /// done loses nothing.
    async fn finish(&mut self) -> Result<(), String> {
        let Some(running) = &mut self.running else {
            return Ok(());
        };
        let done = running.await;
        self.running = None;
        match done {
            Ok(Done::Read(read)) => {
                let tokens = read?;
                self.on_disk = Some(tokens.clone());
                self.held = Some(tokens);
            }
            Ok(Done::Wrote(written)) => self.on_disk = Some(written?),
            Err(_) => return Err("work on the token file did not run".to_owned()),
        }
        Ok(())
    }

    /// Start writing what is held, unless the file has it or work is under way.
    fn save_soon(&mut self) {
        if self.running.is_none() && self.on_disk != self.held {
            if let Some(tokens) = self.held.clone() {
                self.start_write(tokens, Arc::new(AtomicBool::new(true)));
            }
        }
    }

    /// Only when no work is under way.
    fn start_write(&mut self, tokens: Tokens, wanted: Arc<AtomicBool>) {
        let (store, rig) = (Arc::clone(&self.store), self.rig.clone());
        self.on_disk = None;
        self.running = Some(spawn_blocking(move || {
            let written = store.write(&rig, &tokens, &wanted);
            Done::Wrote(written.map(|()| tokens))
        }));
    }

    /// Hold `token` as pending once it is in the file. When this is dropped
    /// before it is done the token is not held, and a write that has not had
    /// its turn yet is not done.
    async fn save_pending(&mut self, token: Token) -> Result<(), String> {
        let _ = self.finish().await;
        let mut next = self.held.clone().unwrap_or_default();
        next.pending = Some(token);
        let wanted = WantedWhileAlive(Arc::new(AtomicBool::new(true)));
        self.start_write(next.clone(), Arc::clone(&wanted.0));
        self.finish().await?;
        self.held = Some(next);
        Ok(())
    }

    /// The token the agent has just proved, and whether it is the pending one.
    /// The pending one is tried first.
    fn which(&self, ours: &Nonce, challenge: &AuthChallengePayload) -> Option<(Token, bool)> {
        let held = self.held.as_ref()?;
        let proved = |token: &&Token| {
            // `==` on a proof looks at every byte.
            proof(token, Prover::Agent, ours, &challenge.nonce) == challenge.proof
        };
        let pending = held.pending.as_ref().filter(proved);
        match pending {
            Some(token) => Some((token.clone(), true)),
            None => Some((held.stored.as_ref().filter(proved)?.clone(), false)),
        }
    }

    /// The agent trusts the link with the pending token or with the stored
    /// one. Either way there is no pending token any more.
    fn proved(&mut self, was_pending: bool) {
        if let Some(held) = &mut self.held {
            let pending = held.pending.take();
            if was_pending {
                held.stored = pending;
            }
        }
    }

    fn holds_stored(&self) -> bool {
        self.held.as_ref().is_some_and(|held| held.stored.is_some())
    }

    fn drop_pending(&mut self) {
        if let Some(held) = &mut self.held {
            held.pending = None;
        }
    }
}

/// 32 bytes from the operating system's random source.
fn random() -> io::Result<[u8; 32]> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
    Ok(bytes)
}

/// The log lines about one agent. A line that is the same as the one before is
/// left out, so a PC that is off is mentioned once and not at every try.
struct Log {
    rig: String,
    last: String,
    since: Instant,
    said: u32,
    unsaid: u32,
}

impl Log {
    fn new(rig: &str) -> Self {
        Self {
            rig: rig.to_owned(),
            last: String::new(),
            since: Instant::now(),
            said: 0,
            unsaid: 0,
        }
    }

    fn say(&mut self, line: fmt::Arguments<'_>) {
        if self.is_new(line.to_string()) {
            note!("agent {}: {}", self.rig, self.last);
        }
    }

    /// Whether the line goes into the log. If so it is `self.last` now.
    fn is_new(&mut self, line: String) -> bool {
        if line == self.last {
            return false;
        }
        if self.since.elapsed() >= Duration::from_secs(60) {
            if self.unsaid > 0 {
                note!("agent {}: {} lines were left out", self.rig, self.unsaid);
            }
            (self.since, self.said, self.unsaid) = (Instant::now(), 0, 0);
        }
        if self.said >= LINES_PER_MINUTE {
            self.unsaid = self.unsaid.saturating_add(1);
            return false;
        }
        self.said += 1;
        self.last = line;
        true
    }
}

#[cfg(test)]
mod tests;
