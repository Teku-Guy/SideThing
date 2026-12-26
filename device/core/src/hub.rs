//! Everything that touches a socket: the HTTP server for the UI files, the UI
//! WebSocket at `/ws`, and the handling of each frame. The rules of the UI link
//! are in `protocol/PROTOCOL.md`.
//!
//! A state frame goes out through one broadcast channel, so every connected UI
//! gets the same frame once, including the one whose command caused it. It is
//! the state, not a reply, so it has no `re`. Only an `error`, and the first
//! state after `hello`, go to one client.
//!
//! The only clock is the one the hub was given. [`Hub::tick`] is public and
//! synchronous so a test can move a [`crate::clock::FakeClock`] and call it.
//!
//! The time of day goes out as `time.now` (PROTOCOL.md, "Time"): after a
//! `hello`, when an agent set the clock, and once a minute. Never while the
//! clock does not know it.

use std::fmt;
use std::net::{IpAddr, Ipv6Addr, SocketAddr};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::Path;
use axum::extract::State;
use axum::http::header::{ACCESS_CONTROL_ALLOW_ORIGIN, CACHE_CONTROL, CONTENT_TYPE};
use axum::http::header::{HOST, ORIGIN};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get};
use axum::Router;
use tokio::sync::{broadcast, oneshot, Notify};
use tokio::time::{interval_at, Instant, MissedTickBehavior};
use tower_http::services::ServeDir;

use sidething_protocol::{
    AgentLinkPayload, AgentLinkState, AgentPairPayload, AttentionReason, DecodeError, Envelope,
    ErrorKind, ErrorPayload, HelloPayload, Payload, PomodoroCommandKind, Source, TimeNowPayload,
};
use sidething_protocol::{
    AudioStatePayload, MediaCommandKind, MediaCommandPayload, MediaStatePayload,
};

use crate::clock::Clock;
use crate::note;
use crate::pomodoro::Pomodoro;

/// The most a browser may send in one frame or one message: the 8 KiB that
/// PROTOCOL.md gives the UI link. The biggest frame the UI sends is a few
/// hundred bytes.
pub const MAX_FRAME_BYTES: usize = 8 * 1024;

/// How far behind a browser may get before it is sent the current state
/// instead. The timer sends at most one small frame a second.
const OUT_QUEUE: usize = 32;

/// How many log lines one connection may cause. Whatever a client sends, it
/// cannot fill the service log.
const LOG_LINES_PER_LINK: u8 = 5;

/// The longest piece of client text that goes into a log line or an `error`.
const MAX_QUOTED_CHARS: usize = 120;

/// How long the UIs go without a `time.now` at most, in the clock's
/// milliseconds.
const TIME_EVERY_MS: u64 = 60_000;

/// The `role` a `hello` on the UI link must carry.
const UI_ROLE: &str = "ui";

/// The timer, the browsers watching it, and the clock they all count on.
#[derive(Debug)]
pub struct Hub {
    timer: Mutex<Pomodoro>,
    out: broadcast::Sender<String>,
    clock: Arc<dyn Clock>,
    next: AtomicU64,
    /// One for each agent the core connects to. Never grows.
    agents: Mutex<Vec<Agent>>,
    /// Whether a UI may accept a pairing: only when every UI is on this device.
    may_accept: bool,
    /// When the UIs were last sent the time, by [`Clock::now_ms`].
    time_told_at: AtomicU64,
    /// Wakes whoever saves the time when an agent set the clock.
    clock_set: Notify,
    /// The last `media.state` of each agent whose link is online, the newest
    /// last.
    media: Mutex<Vec<Playing>>,
    /// The last volume of each agent whose link is online, as its rig and a
    /// level from 0 to 1, the newest last.
    audio: Mutex<Vec<(String, f64)>>,
    /// Commands on their way to an agent's link, each with its rig.
    orders: broadcast::Sender<(String, MediaCommandPayload)>,
    /// The last cover pictures the agents sent whole, the newest last.
    covers: Mutex<Vec<Cover>>,
}

/// How many covers are kept for each agent.
const COVERS_KEPT: usize = 4;
/// A cover larger than this is not kept (PROTOCOL.md).
pub(crate) const COVER_MAX_BYTES: usize = 512 * 1024;

/// A cover picture an agent sent.
#[derive(Debug, Clone)]
struct Cover {
    rig: String,
    key: String,
    mime: &'static str,
    bytes: Arc<[u8]>,
}

/// Whether `key` is a cover's name: 16 lowercase hex characters. It goes
/// into an address, so nothing else may.
pub(crate) fn is_cover_key(key: &str) -> bool {
    key.len() == 16
        && key
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
}

/// What one agent last said is playing.
#[derive(Debug)]
struct Playing {
    rig: String,
    state: MediaStatePayload,
    /// When it came, by [`Clock::now_ms`].
    at_ms: u64,
}

/// What the UIs are told about one agent.
#[derive(Debug)]
struct Agent {
    rig: String,
    state: AgentLinkState,
    /// Where the answer to the prompt goes, while one is wanted.
    answer: Option<oneshot::Sender<bool>>,
}

/// What the hub remembers about one connection.
#[derive(Debug, Default)]
struct Link {
    /// Whether a valid `hello` has arrived. Nothing is acted on before it.
    greeted: bool,
    /// Log lines this connection has caused so far.
    logged: u8,
}

impl Link {
    /// Log a line this client caused, up to [`LOG_LINES_PER_LINK`] of them.
    fn log(&mut self, line: fmt::Arguments<'_>) {
        if self.logged < LOG_LINES_PER_LINK {
            note!("{line}");
        } else if self.logged == LOG_LINES_PER_LINK {
            note!("this connection logged {LOG_LINES_PER_LINK} lines; the rest are dropped");
        }
        self.logged = self.logged.saturating_add(1);
    }
}

/// Client text made safe for one log line: cut short, with control characters
/// (newlines included) and quotes escaped.
pub(crate) fn quoted(text: &str) -> String {
    let mut out: String = text
        .chars()
        .take(MAX_QUOTED_CHARS)
        .flat_map(char::escape_debug)
        .collect();
    if text.chars().nth(MAX_QUOTED_CHARS).is_some() {
        out.push_str("...");
    }
    out
}

impl Hub {
    /// A hub that counts on `clock`. A test passes a fake one.
    pub fn with_clock(pomodoro: Pomodoro, clock: Arc<dyn Clock>) -> Arc<Self> {
        Self::with_agents(pomodoro, clock, Vec::new(), true)
    }

    /// A hub that also tells the UIs about the links to these agents.
    /// `may_accept` is whether a UI may accept a pairing: false when a UI on
    /// another machine can connect, where no button of the device is pressed.
    pub fn with_agents(
        pomodoro: Pomodoro,
        clock: Arc<dyn Clock>,
        rigs: Vec<String>,
        may_accept: bool,
    ) -> Arc<Self> {
        let agent = |rig| Agent {
            rig,
            state: AgentLinkState::Connecting,
            answer: None,
        };
        let (out, _nobody_yet) = broadcast::channel(OUT_QUEUE);
        let (orders, _no_link_yet) = broadcast::channel(OUT_QUEUE);
        Arc::new(Self {
            timer: Mutex::new(pomodoro),
            out,
            clock,
            next: AtomicU64::new(1),
            agents: Mutex::new(rigs.into_iter().map(agent).collect()),
            may_accept,
            time_told_at: AtomicU64::new(0),
            clock_set: Notify::new(),
            media: Mutex::new(Vec::new()),
            audio: Mutex::new(Vec::new()),
            orders,
            covers: Mutex::new(Vec::new()),
        })
    }

    /// An agent has just set the clock. Every UI gets the new time, and
    /// [`Hub::clock_set`] returns.
    pub fn clock_was_set(&self) {
        self.tell_time();
        self.clock_set.notify_one();
    }

    /// Wait until an agent sets the clock. One that was set while nobody
    /// waited counts once.
    pub async fn clock_set(&self) {
        self.clock_set.notified().await;
    }

    /// Send the time to every UI, if it is known, and count the minute to the
    /// next one from here.
    fn tell_time(&self) {
        self.time_told_at
            .store(self.clock.now_ms(), Ordering::Relaxed);
        if self.out.receiver_count() > 0 {
            if let Some(frame) = self.time_frame() {
                let _nobody_listening = self.out.send(frame);
            }
        }
    }

    /// The time as a frame. `None` while the clock does not know it.
    fn time_frame(&self) -> Option<String> {
        let now = self.clock.time_of_day()?;
        let payload = Payload::TimeNow(TimeNowPayload {
            time_ms: now.unix_ms,
            utc_offset_min: now.utc_offset_min,
            rough: now.rough,
        });
        self.frame(payload, None)
    }

    /// The agent `rig` says this is playing. Every UI is told, as the agent
    /// said it, and a UI that arrives later is told too while the link stays
    /// online.
    pub fn media_from(&self, rig: &str, mut state: MediaStatePayload) {
        // The agent names its cover `art:<key>`. A UI gets where to fetch it
        // from here, and nothing when the picture never came whole.
        state.art_url = state
            .art_url
            .as_deref()
            .and_then(|url| url.strip_prefix("art:"))
            .filter(|key| self.cover(key).is_some())
            .map(|key| format!("/art/{key}"));
        {
            let mut media = lock(&self.media);
            media.retain(|playing| playing.rig != rig);
            media.push(Playing {
                rig: rig.to_owned(),
                state: state.clone(),
                at_ms: self.clock.now_ms(),
            });
        }
        if self.out.receiver_count() > 0 {
            if let Some(frame) = self.media_frame(rig, state) {
                let _nobody_listening = self.out.send(frame);
            }
        }
    }

    /// The agent `rig` says its PC's volume is this. Every UI is told, and a
    /// UI that arrives later is told too while the link stays online.
    pub fn audio_from(&self, rig: &str, audio: AudioStatePayload) {
        {
            let mut levels = lock(&self.audio);
            levels.retain(|(from, _)| from != rig);
            levels.push((rig.to_owned(), audio.volume));
        }
        if self.out.receiver_count() > 0 {
            if let Some(frame) = self.audio_frame(rig, audio.volume) {
                let _nobody_listening = self.out.send(frame);
            }
        }
    }

    fn audio_frame(&self, rig: &str, volume: f64) -> Option<String> {
        let from = Source::Agent(rig.to_owned());
        let audio = Payload::AudioState(AudioStatePayload { volume });
        self.frame_from(from, audio, None)
    }

    /// Keep a cover an agent sent whole. Only a JPEG or a PNG under a name
    /// that fits an address is kept.
    pub fn keep_cover(&self, rig: &str, key: &str, mime: &str, bytes: Vec<u8>) {
        let mime = match mime {
            "image/jpeg" => "image/jpeg",
            "image/png" => "image/png",
            _ => return,
        };
        if !is_cover_key(key) || bytes.is_empty() || bytes.len() > COVER_MAX_BYTES {
            return;
        }
        let mut covers = lock(&self.covers);
        covers.retain(|cover| cover.key != key);
        covers.push(Cover {
            rig: rig.to_owned(),
            key: key.to_owned(),
            mime,
            bytes: bytes.into(),
        });
        // The oldest of this agent's goes when it has too many.
        while covers.iter().filter(|cover| cover.rig == rig).count() > COVERS_KEPT {
            let Some(oldest) = covers.iter().position(|cover| cover.rig == rig) else {
                break;
            };
            covers.remove(oldest);
        }
    }

    /// The cover with this name, as its kind and its bytes.
    pub(crate) fn cover(&self, key: &str) -> Option<(&'static str, Arc<[u8]>)> {
        let covers = lock(&self.covers);
        let cover = covers.iter().find(|cover| cover.key == key)?;
        Some((cover.mime, Arc::clone(&cover.bytes)))
    }

    /// The commands the UIs give for an agent's player, each with the rig it
    /// is for. A link takes the ones for its own.
    pub fn media_orders(&self) -> broadcast::Receiver<(String, MediaCommandPayload)> {
        self.orders.subscribe()
    }

    /// Hand a UI's command to the agent whose player the UIs show: the
    /// newest that plays, or else the newest. False when no agent has one.
    /// The volume is a PC's and not a player's: it goes to that agent when
    /// it has said its volume, or else to the one that said its volume last.
    fn order_media(&self, command: &MediaCommandPayload) -> bool {
        let shown = {
            let media = lock(&self.media);
            let playing = media.iter().rev().find(|playing| playing.state.playing);
            playing.or(media.last()).map(|playing| playing.rig.clone())
        };
        let rig = if command.command == MediaCommandKind::Volume {
            let levels = lock(&self.audio);
            let heard = |rig: &String| levels.iter().any(|(from, _)| from == rig);
            let last = levels.last().map(|(from, _)| from.clone());
            shown.filter(heard).or(last)
        } else {
            shown
        };
        let Some(rig) = rig else { return false };
        // No link listening means the agent has just gone: nothing to do.
        let _no_link = self.orders.send((rig, command.clone()));
        true
    }

    fn media_frame(&self, rig: &str, state: MediaStatePayload) -> Option<String> {
        let from = Source::Agent(rig.to_owned());
        self.frame_from(from, Payload::MediaState(state), None)
    }

    /// The link to `rig` is in this state now. Every UI is told when that is
    /// new. A prompt that was up is over: an answer to it comes too late.
    pub fn set_agent(&self, rig: &str, state: AgentLinkState) {
        self.change_agent(rig, state, None);
    }

    /// Show the pairing prompt for `rig`. `replaces` is whether a yes replaces
    /// a pairing the device has with it. The receiver gets the person's
    /// answer, unless the state is set to something else first.
    pub fn ask_to_pair(&self, rig: &str, replaces: bool) -> oneshot::Receiver<bool> {
        let (answer, answered) = oneshot::channel();
        let offer = format!("{:08x}", self.next.fetch_add(1, Ordering::Relaxed));
        let state = AgentLinkState::Pairing { offer, replaces };
        self.change_agent(rig, state, Some(answer));
        answered
    }

    fn change_agent(
        &self,
        rig: &str,
        state: AgentLinkState,
        answer: Option<oneshot::Sender<bool>>,
    ) {
        use AttentionReason::{DeviceStorage, NotPaired, PairingFailed};
        let attention = |reason| AgentLinkState::Attention { reason };
        {
            let mut agents = lock(&self.agents);
            let Some(agent) = agents.iter_mut().find(|agent| agent.rig == rig) else {
                return;
            };
            agent.answer = answer;
            // PROTOCOL.md: these are followed by `not_paired` a second later,
            // and the person has to get to read what happened.
            let hides_failure = state == attention(NotPaired)
                && [attention(PairingFailed), attention(DeviceStorage)].contains(&agent.state);
            if agent.state == state || hides_failure {
                return;
            }
            agent.state = state.clone();
        }
        // What a PC played says nothing once its link is not online.
        if state != AgentLinkState::Online {
            lock(&self.media).retain(|playing| playing.rig != rig);
            lock(&self.audio).retain(|(from, _)| from != rig);
        }
        if self.out.receiver_count() > 0 {
            if let Some(frame) = self.agent_frame(rig, state) {
                let _nobody_listening = self.out.send(frame);
            }
        }
    }

    /// One frame as a UI that has said hello would send it, for a test of
    /// another module. Returns what that UI alone is answered.
    #[cfg(test)]
    pub(crate) fn take_from_ui(&self, frame: &str) -> Vec<String> {
        let mut link = Link {
            greeted: true,
            logged: 0,
        };
        self.handle(&mut link, &mut self.out.subscribe(), frame)
    }

    /// Every frame that goes to all UIs from now on.
    #[cfg(test)]
    pub(crate) fn watch(&self) -> broadcast::Receiver<String> {
        self.out.subscribe()
    }

    /// What the UIs are told about `rig` now.
    pub fn agent_state(&self, rig: &str) -> Option<AgentLinkState> {
        let agents = lock(&self.agents);
        let agent = agents.iter().find(|agent| agent.rig == rig)?;
        Some(agent.state.clone())
    }

    fn agent_frame(&self, rig: &str, state: AgentLinkState) -> Option<String> {
        let rig = rig.to_owned();
        self.frame(Payload::AgentLink(AgentLinkPayload { rig, state }), None)
    }

    /// The person's answer to a pairing prompt, or why it is not taken.
    pub(crate) fn answer_pairing(&self, answer: &AgentPairPayload) -> Result<(), &'static str> {
        if answer.accepted && !self.may_accept {
            return Err(
                "a pairing is accepted on the device only, and this core listens to other machines",
            );
        }
        let mut agents = lock(&self.agents);
        let asked = agents.iter_mut().find(|agent| {
            agent.rig == answer.rig
                && matches!(&agent.state, AgentLinkState::Pairing { offer, .. } if *offer == answer.offer)
        });
        let waiting = asked.and_then(|agent| agent.answer.take());
        let told = waiting.is_some_and(|waiting| waiting.send(answer.accepted).is_ok());
        told.then_some(()).ok_or("that prompt is over")
    }

    /// The HTTP side: `/ws` for the UI, and `ui_dir` as static files. A missing
    /// file answers 404.
    pub fn router(self: &Arc<Self>, ui_dir: impl Into<PathBuf>) -> Router {
        Router::new()
            .route("/ws", any(accept_socket))
            .route("/art/{key}", get(serve_cover))
            .fallback_service(ServeDir::new(ui_dir.into()))
            .with_state(Arc::clone(self))
    }

    /// The timer's own task: one tick a second, forever.
    ///
    /// With `MissedTickBehavior::Delay`, a starved task ticks late instead of in
    /// a burst, and [`Pomodoro::advance`] counts what the clock says has passed,
    /// so a late tick loses no time. Time the device spends suspended is not
    /// counted (guess): the real clock is a `std::time::Instant`, which on Linux
    /// normally stops during suspend.
    pub async fn run_ticks(self: &Arc<Self>) {
        let mut ticker = interval_at(
            Instant::now() + Duration::from_secs(1),
            Duration::from_secs(1),
        );
        ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            ticker.tick().await;
            self.tick();
        }
    }

    /// Let the timer catch up with the clock, and send the state if it is
    /// running or a block ended. Then send the time, if a minute has passed
    /// since it was last sent. Public so a test can call it after moving a
    /// fake clock.
    pub fn tick(&self) {
        self.change(|timer, clock| {
            let finished = timer.advance(clock);
            let moved = timer.running() || !finished.is_empty();
            (finished, moved)
        });
        let told_at = self.time_told_at.load(Ordering::Relaxed);
        if self.clock.now_ms().saturating_sub(told_at) >= TIME_EVERY_MS {
            self.tell_time();
        }
    }

    /// The one way the timer changes. `act` returns the blocks that ended by
    /// themselves and whether the state is worth sending; the blocks are logged
    /// and the state goes to every connected UI.
    fn change(&self, act: impl FnOnce(&mut Pomodoro, &dyn Clock) -> (Vec<usize>, bool)) {
        let (finished, publish) = {
            let mut timer = lock(&self.timer);
            act(&mut timer, self.clock.as_ref())
        };
        for index in finished {
            note!("block {} ended by itself", index + 1);
        }
        // Nobody connected is normal, and then there is nothing to encode.
        if publish && self.out.receiver_count() > 0 {
            if let Some(frame) = self.state_frame() {
                let _nobody_listening = self.out.send(frame);
            }
        }
    }

    /// The current state as a frame, or `None` if it could not be written.
    fn state_frame(&self) -> Option<String> {
        let state = lock(&self.timer).state();
        self.frame(Payload::PomodoroState(state), None)
    }

    /// Everything a UI is told when it arrives: the timer, then each agent,
    /// then the time if it is known.
    fn all_frames(&self) -> Vec<String> {
        let agents: Vec<_> = lock(&self.agents)
            .iter()
            .map(|agent| (agent.rig.clone(), agent.state.clone()))
            .collect();
        let agents = agents
            .into_iter()
            .filter_map(|(rig, state)| self.agent_frame(&rig, state));
        let states = self.state_frame().into_iter().chain(agents);
        // A track that plays has moved on since its agent said where it was.
        let now_ms = self.clock.now_ms();
        let media: Vec<_> = lock(&self.media)
            .iter()
            .map(|playing| {
                let mut state = playing.state.clone();
                if state.playing {
                    let on = state.position_ms + now_ms.saturating_sub(playing.at_ms);
                    state.position_ms = match state.duration_ms {
                        0 => on,
                        length => on.min(length),
                    };
                }
                (playing.rig.clone(), state)
            })
            .collect();
        let media = media
            .into_iter()
            .filter_map(|(rig, state)| self.media_frame(&rig, state));
        let audio: Vec<_> = lock(&self.audio).clone();
        let audio = audio
            .into_iter()
            .filter_map(|(rig, volume)| self.audio_frame(&rig, volume));
        states
            .chain(media)
            .chain(audio)
            .chain(self.time_frame())
            .collect()
    }

    /// One browser, from connect to close.
    async fn serve(&self, mut socket: WebSocket) {
        let mut watch = self.out.subscribe();
        let mut link = Link::default();
        loop {
            let out = tokio::select! {
                inbound = socket.recv() => match inbound {
                    Some(Ok(Message::Text(frame))) => {
                        self.handle(&mut link, &mut watch, frame.as_str())
                    }
                    Some(Ok(Message::Binary(_))) => {
                        link.log(format_args!("ignored a binary frame; a frame is JSON text"));
                        Vec::new()
                    }
                    Some(Ok(Message::Close(_))) | None => return,
                    // Ping and pong are answered by the WebSocket layer.
                    Some(Ok(_)) => Vec::new(),
                    Some(Err(error)) => {
                        link.log(format_args!("the UI link broke: {}", quoted(&error.to_string())));
                        return;
                    }
                },
                next = watch.recv() => match next {
                    // PROTOCOL.md: nothing but `error` before the UI's `hello`.
                    Ok(_) if !link.greeted => Vec::new(),
                    Ok(frame) => vec![frame],
                    Err(broadcast::error::RecvError::Lagged(lost)) => {
                        link.log(format_args!("a browser fell {lost} frame(s) behind"));
                        self.catch_up(&link, &mut watch)
                    }
                    Err(broadcast::error::RecvError::Closed) => return,
                },
            };
            for frame in out {
                if socket.send(Message::text(frame)).await.is_err() {
                    return;
                }
            }
        }
    }

    /// What a browser that fell behind is sent: the states as they are now. The
    /// older frames still queued in `watch` are dropped, so none follows them.
    fn catch_up(&self, link: &Link, watch: &mut broadcast::Receiver<String>) -> Vec<String> {
        // Before the states are read, as in `greet`.
        *watch = watch.resubscribe();
        match link.greeted {
            true => self.all_frames(),
            false => Vec::new(),
        }
    }

    /// Handle one frame from a browser. Returns the frames to send back to that
    /// browser alone: an `error`, or the first states after its `hello`.
    fn handle(
        &self,
        link: &mut Link,
        watch: &mut broadcast::Receiver<String>,
        frame: &str,
    ) -> Vec<String> {
        let envelope = match Envelope::decode(frame) {
            Ok(envelope) => envelope,
            Err(failure) => return Vec::from_iter(self.refuse(link, &failure)),
        };
        if !link.greeted {
            return match &envelope.payload {
                Payload::Hello(hello) => self.greet(link, watch, hello, &envelope.id),
                _ => {
                    link.log(format_args!("refused a frame that came before hello"));
                    Vec::from_iter(self.error(
                        "hello_required",
                        "send hello first; this frame was not acted on",
                        Some(&envelope.id),
                    ))
                }
            };
        }
        match &envelope.payload {
            Payload::PomodoroCommand(command) => self.command(command.command),
            // Until the core reads the input device, input from the UI only
            // clears the "block done" notice (SPEC.md, interim input rule). Not
            // logged: a turning dial sends many of these.
            Payload::InputEvent(_) => self.change(|timer, _| (Vec::new(), timer.note_input())),
            Payload::AgentPair(answer) => {
                // One that is taken is logged by the link it is about.
                if let Err(reason) = self.answer_pairing(answer) {
                    let rig = quoted(&answer.rig);
                    link.log(format_args!("ignored an answer for \"{rig}\": {reason}"));
                }
            }
            Payload::MediaCommand(command) => {
                if !self.order_media(command) {
                    let message = match command.command {
                        MediaCommandKind::Volume => "no PC has said its volume",
                        _ => "no PC has said what it plays",
                    };
                    return Vec::from_iter(self.error("no_player", message, Some(&envelope.id)));
                }
            }
            Payload::Hello(_) => link.log(format_args!("ignored a second hello")),
            Payload::Unknown { name, .. } => link.log(format_args!(
                "ignored a message of unknown type \"{}\"",
                quoted(name)
            )),
            other => link.log(format_args!(
                "ignored {}: the device core does not handle it yet",
                other.message_type().as_str()
            )),
        }
        Vec::new()
    }

    /// Take a `hello`, or refuse it. A good one is answered with the states, and
    /// drops the frames still queued in `watch` from before it.
    fn greet(
        &self,
        link: &mut Link,
        watch: &mut broadcast::Receiver<String>,
        hello: &HelloPayload,
        id: &str,
    ) -> Vec<String> {
        if hello.role != UI_ROLE {
            link.log(format_args!(
                "refused a hello with role \"{}\"",
                quoted(&hello.role)
            ));
            let refusal = self.error("bad_hello", "role must be \"ui\" on this link", Some(id));
            return Vec::from_iter(refusal);
        }
        if hello.version.trim().is_empty() {
            link.log(format_args!("refused a hello with an empty version"));
            return Vec::from_iter(self.error("bad_hello", "version must not be empty", Some(id)));
        }
        link.greeted = true;
        link.log(format_args!(
            "a UI connected, version \"{}\"",
            quoted(&hello.version)
        ));
        // Before the state is read, not after: a change in between is then sent
        // twice at worst, never lost.
        *watch = watch.resubscribe();
        self.all_frames()
    }

    fn command(&self, command: PomodoroCommandKind) {
        note!("pomodoro {command:?} from the UI");
        self.change(|timer, clock| (timer.command(command, clock), true));
    }

    /// The `error` for a frame the protocol crate refused: `bad_payload` when
    /// the payload is what is wrong, `bad_frame` for anything else.
    fn refuse(&self, link: &mut Link, failure: &DecodeError) -> Option<String> {
        let reason = quoted(&failure.to_string());
        link.log(format_args!("refused a frame: {reason}"));
        let code = match failure.kind() {
            ErrorKind::InvalidPayload => "bad_payload",
            _ => "bad_frame",
        };
        self.error(code, &reason, failure.id.as_deref())
    }

    /// An `error` frame. PROTOCOL.md: when it answers a frame, that frame's id
    /// goes in both the envelope's `re` and the payload's `re`.
    fn error(&self, code: &str, message: &str, re: Option<&str>) -> Option<String> {
        let payload = Payload::Error(ErrorPayload {
            code: code.to_owned(),
            message: message.to_owned(),
            re: re.map(str::to_owned),
        });
        self.frame(payload, re)
    }

    fn frame(&self, payload: Payload, in_reply_to: Option<&str>) -> Option<String> {
        self.frame_from(Source::Device, payload, in_reply_to)
    }

    /// A frame that says who it is from: the core, or the agent whose words
    /// it passes on.
    fn frame_from(
        &self,
        from: Source,
        payload: Payload,
        in_reply_to: Option<&str>,
    ) -> Option<String> {
        let kind = payload.message_type();
        let id = format!("{:08x}", self.next.fetch_add(1, Ordering::Relaxed));
        let mut envelope = Envelope::new(id, self.clock.unix_ms(), from, payload);
        envelope.re = in_reply_to.map(str::to_owned);
        match envelope.encode() {
            Ok(frame) => Some(frame),
            Err(error) => {
                note!("could not write a {} frame: {error}", kind.as_str());
                None
            }
        }
    }
}

/// A cover picture, for the UI's `<img>`. Its name is made from its bytes,
/// so a browser may keep it for good.
async fn serve_cover(State(hub): State<Arc<Hub>>, Path(key): Path<String>) -> Response {
    match hub.cover(&key) {
        Some((mime, bytes)) => {
            let headers = [
                (CONTENT_TYPE, mime),
                (CACHE_CONTROL, "private, max-age=31536000, immutable"),
                // A UI served from another address (a development page) may
                // read the pixels too, to take the cover's colour.
                (ACCESS_CONTROL_ALLOW_ORIGIN, "*"),
            ];
            (headers, bytes.to_vec()).into_response()
        }
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

/// Take a lock. A poisoned one is recovered: neither the timer nor the agents
/// hold a half-made state worth stopping the device for.
fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Hand a browser's socket to the hub, unless another site's page opened it.
async fn accept_socket(
    ws: WebSocketUpgrade,
    State(hub): State<Arc<Hub>>,
    headers: HeaderMap,
) -> Response {
    if !origin_allowed(&headers) {
        let origin = headers.get(ORIGIN).map(|value| value.as_bytes());
        note!(
            "refused a socket from origin \"{}\"",
            quoted(&String::from_utf8_lossy(origin.unwrap_or_default()))
        );
        return StatusCode::FORBIDDEN.into_response();
    }
    ws.max_message_size(MAX_FRAME_BYTES)
        .max_frame_size(MAX_FRAME_BYTES)
        .on_upgrade(move |socket| async move { hub.serve(socket).await })
}

/// Whether the page that opened the socket is the core's own UI.
///
/// A browser always sends `Origin` with a WebSocket request, and any page on
/// any site may try to open one to localhost. The origin is accepted only when
/// it is `http://` plus the very `Host` the request was sent to, and that host
/// is `localhost` or an IP address: another site's page has another origin, and
/// a DNS name pointed at this device is not an IP address. A request with no
/// `Origin` is not from a browser page (tests, command-line tools) and is let in.
fn origin_allowed(headers: &HeaderMap) -> bool {
    let Some(origin) = headers.get(ORIGIN) else {
        return true;
    };
    let host = headers.get(HOST).and_then(|value| value.to_str().ok());
    let authority = origin
        .to_str()
        .ok()
        .and_then(|origin| origin.strip_prefix("http://"));
    match (authority, host) {
        (Some(authority), Some(host)) => {
            authority.eq_ignore_ascii_case(host) && is_local_authority(authority)
        }
        _ => false,
    }
}

/// `localhost` or an IP address, with or without a port.
fn is_local_authority(authority: &str) -> bool {
    if authority.parse::<SocketAddr>().is_ok() || authority.parse::<IpAddr>().is_ok() {
        return true;
    }
    let bare_v6 = authority
        .strip_prefix('[')
        .and_then(|rest| rest.strip_suffix(']'));
    if bare_v6.is_some_and(|address| address.parse::<Ipv6Addr>().is_ok()) {
        return true;
    }
    let (name, port) = match authority.rsplit_once(':') {
        Some((name, port)) => (name, Some(port)),
        None => (authority, None),
    };
    name.eq_ignore_ascii_case("localhost") && port.is_none_or(|port| port.parse::<u16>().is_ok())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clock::{FakeClock, SetClock as _};
    use crate::pomodoro::{Block, BlockPhase};
    use tokio::sync::broadcast::error::TryRecvError;

    fn headers(origin: Option<&str>, host: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(HOST, host.parse().expect("a host"));
        if let Some(origin) = origin {
            headers.insert(ORIGIN, origin.parse().expect("an origin"));
        }
        headers
    }

    #[test]
    fn the_cores_own_page_and_no_origin_are_let_in() {
        for (origin, host) in [
            (None, "localhost:8765"),
            (Some("http://localhost:8765"), "localhost:8765"),
            (Some("http://LOCALHOST:8765"), "localhost:8765"),
            (Some("http://127.0.0.1:8765"), "127.0.0.1:8765"),
            (Some("http://[::1]:8765"), "[::1]:8765"),
            (Some("http://192.0.2.7:9000"), "192.0.2.7:9000"),
            (Some("http://localhost"), "localhost"),
        ] {
            assert!(origin_allowed(&headers(origin, host)), "{origin:?} {host}");
        }
    }

    #[test]
    fn another_sites_page_is_kept_out() {
        for (origin, host) in [
            // Another site's page opening a socket to this device.
            (Some("http://example.com"), "localhost:8765"),
            (Some("https://example.com"), "localhost:8765"),
            // Another port on this device is another origin.
            (Some("http://localhost:3000"), "localhost:8765"),
            // A DNS name pointed at this device (DNS rebinding).
            (Some("http://example.com:8765"), "example.com:8765"),
            (
                Some("http://localhost.example.com:8765"),
                "localhost.example.com:8765",
            ),
            (Some("https://localhost:8765"), "localhost:8765"),
            (Some("null"), "localhost:8765"),
            (Some("http://localhost:99999"), "localhost:99999"),
        ] {
            assert!(!origin_allowed(&headers(origin, host)), "{origin:?} {host}");
        }
    }

    #[test]
    fn a_state_from_before_hello_is_not_sent_after_it() {
        let clock = FakeClock::new();
        let block = Block {
            phase: BlockPhase::Work,
            minutes: 50,
        };
        let timer = Pomodoro::new(vec![block], &clock).expect("one block");
        let hub = Hub::with_clock(timer, Arc::new(clock.clone()));
        let mut link = Link::default();
        let mut watch = hub.out.subscribe();

        // Two states are published, and still queued when the hello is read.
        hub.command(PomodoroCommandKind::Start);
        clock.advance(60_000);
        hub.tick();
        assert_eq!(watch.len(), 2, "queued before the hello");

        let hello = r#"{"v":0,"type":"hello","id":"h1","ts":1,"from":"ui","payload":{"role":"ui","version":"0"}}"#;
        let first = hub.handle(&mut link, &mut watch, hello).remove(0);
        assert!(first.contains("\"remaining_s\":2940"), "current: {first}");
        assert_eq!(watch.try_recv(), Err(TryRecvError::Empty), "nothing stale");

        // What changes after the hello still arrives.
        clock.advance(60_000);
        hub.tick();
        let next = watch.try_recv().expect("the next state");
        assert!(next.contains("\"remaining_s\":2880"), "{next}");
    }

    #[test]
    fn a_ui_that_fell_behind_gets_no_old_prompt_after_the_current_states() {
        let clock = FakeClock::new();
        let block = Block {
            phase: BlockPhase::Work,
            minutes: 50,
        };
        let timer = Pomodoro::new(vec![block], &clock).expect("one block");
        let rigs = vec!["desktop".to_owned()];
        let hub = Hub::with_agents(timer, Arc::new(clock), rigs, true);
        let link = Link {
            greeted: true,
            logged: 0,
        };
        let mut watch = hub.out.subscribe();
        for _ in 0..OUT_QUEUE {
            let _prompt = hub.ask_to_pair("desktop", false);
            hub.set_agent("desktop", AgentLinkState::Offline);
        }
        assert!(matches!(watch.try_recv(), Err(TryRecvError::Lagged(_))));

        let frames = hub.catch_up(&link, &mut watch);
        assert_eq!(frames.len(), 2, "the timer and the one agent");
        assert!(frames[1].contains("\"offline\""), "{}", frames[1]);
        assert_eq!(watch.try_recv(), Err(TryRecvError::Empty), "nothing old");
        hub.set_agent("desktop", AgentLinkState::Online);
        assert!(watch.try_recv().expect("news").contains("\"online\""));
    }

    const HELLO: &str = r#"{"v":0,"type":"hello","id":"h1","ts":1,"from":"ui","payload":{"role":"ui","version":"0"}}"#;
    const NOW_MS: u64 = 1_800_000_000_000;

    /// A hub with one agent, and the clock it counts on.
    fn hub_and_clock() -> (Arc<Hub>, FakeClock) {
        let clock = FakeClock::new();
        let block = Block {
            phase: BlockPhase::Work,
            minutes: 50,
        };
        let timer = Pomodoro::new(vec![block], &clock).expect("one block");
        let rigs = vec!["desktop".to_owned()];
        let hub = Hub::with_agents(timer, Arc::new(clock.clone()), rigs, true);
        (hub, clock)
    }

    /// The types of the frames, and the payload of the last one.
    fn read(frames: &[String]) -> (Vec<String>, serde_json::Value) {
        let frames = frames.iter().map(|frame| {
            let frame: serde_json::Value = serde_json::from_str(frame).expect("JSON");
            let kind = frame["type"].as_str().expect("a type").to_owned();
            (kind, frame["payload"].clone())
        });
        let (kinds, payloads): (Vec<_>, Vec<_>) = frames.unzip();
        (kinds, payloads.last().cloned().unwrap_or_default())
    }

    #[test]
    fn a_ui_is_told_the_time_after_hello_only_when_it_is_known() {
        let (hub, clock) = hub_and_clock();
        let greet = || {
            let mut watch = hub.out.subscribe();
            read(&hub.handle(&mut Link::default(), &mut watch, HELLO))
        };
        let (kinds, _) = greet();
        assert_eq!(kinds, ["pomodoro.state", "agent.link"], "no time yet");

        // The saved time: rough, and no offset when none was saved.
        clock.restore(NOW_MS, None);
        clock.advance(1_500);
        let (kinds, time) = greet();
        assert_eq!(kinds, ["pomodoro.state", "agent.link", "time.now"]);
        let rough = serde_json::json!({"time_ms": NOW_MS + 1_500, "rough": true});
        assert_eq!(time, rough);

        // An agent set it: the offset is there and `rough` is gone.
        clock.set(NOW_MS + 9_000, Some(-480));
        let (kinds, time) = greet();
        assert_eq!(kinds.last().map(String::as_str), Some("time.now"));
        let sure = serde_json::json!({"time_ms": NOW_MS + 9_000, "utc_offset_min": -480});
        assert_eq!(time, sure);

        // One that fell behind is told again too.
        let greeted = Link {
            greeted: true,
            logged: 0,
        };
        let (kinds, time) = read(&hub.catch_up(&greeted, &mut hub.out.subscribe()));
        assert_eq!(kinds, ["pomodoro.state", "agent.link", "time.now"]);
        assert_eq!(time, sure);
    }

    #[test]
    fn every_ui_is_told_the_time_when_it_is_set_and_once_a_minute() {
        let (hub, clock) = hub_and_clock();
        let mut watch = hub.out.subscribe();
        // An hour of ticks with a clock that does not know the time.
        for _ in 0..60 {
            clock.advance(TIME_EVERY_MS);
            hub.tick();
        }
        hub.clock_was_set();
        assert_eq!(watch.try_recv(), Err(TryRecvError::Empty), "nothing to say");

        clock.restore(NOW_MS, Some(60));
        clock.advance(TIME_EVERY_MS);
        hub.tick();
        let (kinds, time) = read(&[watch.try_recv().expect("the minute's frame")]);
        assert_eq!(kinds, ["time.now"]);
        let rough =
            serde_json::json!({"time_ms": NOW_MS + 60_000, "utc_offset_min": 60, "rough": true});
        assert_eq!(time, rough);

        // Set half a minute later: told at once, and the minute starts there.
        clock.advance(30_000);
        hub.tick();
        assert_eq!(watch.try_recv(), Err(TryRecvError::Empty), "not yet");
        clock.set(NOW_MS, None);
        hub.clock_was_set();
        let (_, time) = read(&[watch.try_recv().expect("the set time")]);
        assert_eq!(
            time,
            serde_json::json!({"time_ms": NOW_MS, "utc_offset_min": 60})
        );
        for second in 1..=120 {
            clock.advance(1_000);
            hub.tick();
            match second % 60 {
                0 => {
                    let (_, time) = read(&[watch.try_recv().expect("a minute on")]);
                    assert_eq!(time["time_ms"], NOW_MS + second * 1_000);
                    assert!(time.get("rough").is_none(), "{time}");
                }
                _ => assert_eq!(watch.try_recv(), Err(TryRecvError::Empty), "{second}"),
            }
        }
    }

    fn song(title: &str, playing: bool) -> MediaStatePayload {
        MediaStatePayload {
            source: sidething_protocol::MediaSource::Pc,
            app: "Chrome".to_owned(),
            title: title.to_owned(),
            artist: String::new(),
            position_ms: 10_000,
            duration_ms: 60_000,
            playing,
            can_seek: true,
            art_url: None,
        }
    }

    fn json(frame: &str) -> serde_json::Value {
        serde_json::from_str(frame).expect("a frame")
    }

    #[test]
    fn what_an_agent_plays_goes_to_every_ui_as_the_agent_said_it() {
        let (hub, clock) = hub_and_clock();
        hub.set_agent("desktop", AgentLinkState::Online);
        let mut watch = hub.out.subscribe();
        hub.media_from("desktop", song("A video", true));
        let told = json(&watch.try_recv().expect("the state"));
        assert_eq!(told["type"], "media.state");
        assert_eq!(
            told["from"], "agent:desktop",
            "the UI tells PCs apart by it"
        );
        assert_eq!(told["payload"]["title"], "A video");
        assert_eq!(told["payload"]["position_ms"], 10_000);

        // A UI that arrives four seconds later gets it counted on.
        clock.advance(4_000);
        let frames = hub.handle(&mut Link::default(), &mut hub.out.subscribe(), HELLO);
        let late: Vec<_> = frames.iter().map(|frame| json(frame)).collect();
        let kinds: Vec<_> = late.iter().map(|frame| frame["type"].clone()).collect();
        assert_eq!(kinds, ["pomodoro.state", "agent.link", "media.state"]);
        assert_eq!(late[2]["payload"]["position_ms"], 14_000);
        assert_eq!(late[2]["from"], "agent:desktop");

        // Once the PC is away, what it played is forgotten.
        hub.set_agent("desktop", AgentLinkState::Offline);
        let frames = hub.handle(&mut Link::default(), &mut hub.out.subscribe(), HELLO);
        assert_eq!(frames.len(), 2, "{frames:?}");
    }

    #[test]
    fn a_media_command_goes_to_the_agent_that_plays_or_is_refused() {
        let (hub, _clock) = hub_and_clock();
        let mut link = Link {
            greeted: true,
            logged: 0,
        };
        let mut watch = hub.out.subscribe();
        let mut orders = hub.media_orders();
        let next = r#"{"v":0,"type":"media.command","id":"m1","ts":1,"from":"ui","payload":{"source":"pc","command":"next"}}"#;

        let refused = hub.handle(&mut link, &mut watch, next);
        let error = json(&refused[0]);
        assert_eq!(error["payload"]["code"], "no_player");
        assert_eq!(error["re"], "m1");
        assert!(orders.try_recv().is_err(), "nothing was passed on");

        hub.set_agent("desktop", AgentLinkState::Online);
        hub.media_from("desktop", song("A video", false));
        assert!(hub.handle(&mut link, &mut watch, next).is_empty());
        let (rig, command) = orders.try_recv().expect("the command");
        assert_eq!(rig, "desktop");
        assert_eq!(command.command, sidething_protocol::MediaCommandKind::Next);
    }

    #[test]
    fn a_pcs_volume_goes_to_every_ui_and_is_set_with_nothing_playing() {
        let (hub, _clock) = hub_and_clock();
        let mut link = Link {
            greeted: true,
            logged: 0,
        };
        let mut watch = hub.out.subscribe();
        let mut orders = hub.media_orders();
        let louder = r#"{"v":0,"type":"media.command","id":"v1","ts":1,"from":"ui","payload":{"source":"pc","command":"volume","value":0.5}}"#;

        // No PC has said its volume: there is nobody to send it to.
        let refused = hub.handle(&mut link, &mut watch, louder);
        assert_eq!(json(&refused[0])["payload"]["code"], "no_player");

        hub.set_agent("desktop", AgentLinkState::Online);
        let _link_frame = watch.try_recv();
        hub.audio_from("desktop", AudioStatePayload { volume: 0.4 });
        let told = json(&watch.try_recv().expect("the volume"));
        assert_eq!(told["type"], "audio.state");
        assert_eq!(told["from"], "agent:desktop");
        assert_eq!(told["payload"]["volume"], 0.4);

        // Nothing plays, and the command still reaches the PC.
        assert!(hub.handle(&mut link, &mut watch, louder).is_empty());
        let (rig, command) = orders.try_recv().expect("the command");
        assert_eq!(rig, "desktop");
        assert_eq!(command.value, Some(0.5));

        // A UI that arrives later is told, until the PC is away.
        let frames = hub.handle(&mut Link::default(), &mut hub.out.subscribe(), HELLO);
        let kinds: Vec<_> = frames
            .iter()
            .map(|frame| json(frame)["type"].clone())
            .collect();
        assert_eq!(kinds, ["pomodoro.state", "agent.link", "audio.state"]);
        hub.set_agent("desktop", AgentLinkState::Offline);
        let frames = hub.handle(&mut Link::default(), &mut hub.out.subscribe(), HELLO);
        assert_eq!(frames.len(), 2, "{frames:?}");
        assert_eq!(
            json(&hub.handle(&mut link, &mut watch, louder)[0])["payload"]["code"],
            "no_player"
        );
    }

    #[tokio::test]
    async fn a_set_clock_wakes_whoever_saves_the_time_once() {
        let (hub, _clock) = hub_and_clock();
        // Set twice while nobody waited: that counts once.
        hub.clock_was_set();
        hub.clock_was_set();
        let wait = Duration::from_millis(50);
        assert!(tokio::time::timeout(wait, hub.clock_set()).await.is_ok());
        assert!(tokio::time::timeout(wait, hub.clock_set()).await.is_err());
    }

    #[test]
    fn client_text_is_cut_and_cannot_break_a_log_line() {
        assert_eq!(quoted("plain"), "plain");
        assert_eq!(quoted("one\ntwo\r\u{1b}[31m"), "one\\ntwo\\r\\u{1b}[31m");
        let long = quoted(&"x".repeat(5_000));
        assert_eq!(long.len(), MAX_QUOTED_CHARS + 3);
        assert!(long.ends_with("..."));
        assert!(!quoted(&"\n".repeat(5_000)).contains('\n'));
    }

    #[test]
    fn a_connection_stops_logging_after_its_share() {
        let mut link = Link::default();
        for _ in 0..1_000 {
            link.log(format_args!("(test) one line a client caused"));
        }
        assert_eq!(link.logged, u8::MAX, "counted, and never wrapped to zero");
    }
}
