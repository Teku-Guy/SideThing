//! Everything that touches a socket: the HTTP server for the UI files, the UI
//! WebSocket at `/ws`, and the handling of each frame.
//!
//! A state frame goes out through one broadcast channel, so every connected UI
//! gets the same frame once, including the one whose command caused it. It is
//! the state, not a reply, so it has no `re`. Only an `error` goes to one
//! client, with `re` set to the id of the frame it refuses.
//!
//! The only clock is the one the hub was given. [`Hub::tick`] is public and
//! synchronous so a test can move a [`crate::clock::FakeClock`] and call it.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::response::IntoResponse;
use axum::routing::any;
use axum::Router;
use tokio::sync::broadcast;
use tokio::time::{interval_at, Instant, MissedTickBehavior};
use tower_http::services::ServeDir;

use sidething_protocol::{
    DecodeError, Envelope, ErrorKind, ErrorPayload, Payload, PomodoroCommandKind,
    PomodoroStatePayload, Source,
};

use crate::clock::{Clock, SystemClock};
use crate::note;
use crate::pomodoro::Pomodoro;

/// The most a browser may send in one frame. PROTOCOL.md sets no limit, so this
/// is ours: the biggest frame this device speaks is a few hundred bytes, so
/// anything near this is not one of ours and is not worth reading.
const MAX_FRAME_BYTES: usize = 8 * 1024;

/// How far behind a browser may get before we stop chasing it. The timer sends
/// one small frame a second at most, so this is a lot of seconds.
const OUT_QUEUE: usize = 32;

/// The timer, the browsers watching it, and the clock they all count on.
#[derive(Debug)]
pub struct Hub {
    timer: Mutex<Pomodoro>,
    out: broadcast::Sender<String>,
    clock: Arc<dyn Clock>,
    next: AtomicU64,
}

impl Hub {
    /// A hub that counts on the real clock.
    pub fn new(pomodoro: Pomodoro) -> Arc<Self> {
        Self::with_clock(pomodoro, Arc::new(SystemClock::new()))
    }

    /// A hub that counts on a clock the caller controls, so a test never waits.
    pub fn with_clock(pomodoro: Pomodoro, clock: Arc<dyn Clock>) -> Arc<Self> {
        let (out, _nobody_yet) = broadcast::channel(OUT_QUEUE);
        Arc::new(Self {
            timer: Mutex::new(pomodoro),
            out,
            clock,
            next: AtomicU64::new(1),
        })
    }

    /// The HTTP side of the device: `/ws` for the UI, and `ui_dir` as the files.
    ///
    /// A path that is missing answers 404, which is the honest answer: the device
    /// core has no page of its own to show instead.
    pub fn router(self: &Arc<Self>, ui_dir: impl Into<PathBuf>) -> Router {
        Router::new()
            .route("/ws", any(accept_socket))
            .fallback_service(ServeDir::new(ui_dir.into()))
            .with_state(Arc::clone(self))
    }

    /// The timer's own task: one tick a second, forever.
    ///
    /// `MissedTickBehavior::Delay` matters here. If the device sleeps or the CPU
    /// starves this task, the ticks come later rather than all at once, and
    /// [`Pomodoro::advance`] still counts the real elapsed time, so the timer is
    /// late but never wrong about where it is.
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

    /// Let one second of the timer pass, and send the state if anything moved.
    ///
    /// Public for the tests in `tests/`: they move a fake clock and call this,
    /// instead of sleeping for twenty minutes.
    pub fn tick(&self) {
        let (finished, frame) = {
            let mut timer = self.lock();
            let finished = timer.advance(self.clock.as_ref());
            // A finished block is a screen change even when the timer stopped with
            // it; otherwise only a running timer has anything to report.
            let worth_sending = timer.running() || !finished.is_empty();
            let frame = if worth_sending {
                self.state_frame(&timer.state())
            } else {
                None
            };
            (finished, frame)
        };
        for index in finished {
            note!("block {} ended by itself", index + 1);
        }
        if let Some(frame) = frame {
            self.publish(&frame);
        }
    }

    /// One browser, from hello to goodbye.
    async fn serve(&self, mut socket: WebSocket) {
        let mut watch = self.out.subscribe();
        // Say where the timer stands before being asked: the UI draws its first
        // screen from this frame, and a page reload finds the same timer.
        let first = {
            let timer = self.lock();
            self.state_frame(&timer.state())
        };
        let Some(first) = first else { return };
        if socket.send(Message::text(first)).await.is_err() {
            return;
        }
        loop {
            let out = tokio::select! {
                inbound = socket.recv() => match inbound {
                    Some(Ok(Message::Text(frame))) => self.handle(frame.as_str()),
                    Some(Ok(Message::Binary(_))) => {
                        note!("ignored a binary frame; a frame is JSON text");
                        None
                    }
                    Some(Ok(Message::Close(_))) | None => return,
                    // A browser cannot send a ping, pong or protocol frame, so
                    // there is nothing to do with one.
                    Some(Ok(_)) => None,
                    Some(Err(error)) => {
                        note!("the UI link broke: {error}");
                        return;
                    }
                },
                next = watch.recv() => match next {
                    Ok(frame) => Some(frame),
                    Err(broadcast::error::RecvError::Lagged(lost)) => {
                        note!("a browser fell {lost} frame(s) behind; sending it where the timer is now");
                        let timer = self.lock();
                        self.state_frame(&timer.state())
                    }
                    Err(broadcast::error::RecvError::Closed) => return,
                },
            };
            let Some(frame) = out else { continue };
            if socket.send(Message::text(frame)).await.is_err() {
                return;
            }
        }
    }

    /// Handle one frame from a browser. Returns the frame to send back to that
    /// browser alone, which is only ever an `error`.
    fn handle(&self, frame: &str) -> Option<String> {
        let envelope = match Envelope::decode(frame) {
            Ok(envelope) => envelope,
            Err(failure) => return self.refuse(&failure),
        };
        match &envelope.payload {
            Payload::PomodoroCommand(command) => {
                self.command(command.command);
                None
            }
            Payload::InputEvent(_) => {
                self.input();
                None
            }
            Payload::Hello(_) => {
                note!("hello from a browser ({})", envelope.id);
                None
            }
            Payload::Unknown { name, .. } => {
                note!("ignored a message this build does not know: {name}");
                None
            }
            other => {
                note!(
                    "ignored {} from {}: the device core takes commands, input and hello",
                    other.message_type().as_str(),
                    envelope.from.as_str()
                );
                None
            }
        }
    }

    fn command(&self, command: PomodoroCommandKind) {
        let frame = {
            let mut timer = self.lock();
            timer.command(command, self.clock.as_ref());
            self.state_frame(&timer.state())
        };
        note!("pomodoro {command:?} from the UI");
        if let Some(frame) = frame {
            self.publish(&frame);
        }
    }

    /// The browser reported input. Until the core reads the input device, all
    /// it does with one is clear the "block done" notice (SPEC.md, interim input
    /// rule). Not logged: a turning dial sends many of these.
    fn input(&self) {
        let cleared = self.lock().note_input();
        if cleared {
            note!("input cleared the block done notice");
            self.publish_state();
        }
    }

    /// The frame for a state, or `None` if it could not be written.
    fn state_frame(&self, state: &PomodoroStatePayload) -> Option<String> {
        self.frame(Payload::PomodoroState(state.clone()), None)
    }

    fn publish_state(&self) {
        let frame = {
            let timer = self.lock();
            self.state_frame(&timer.state())
        };
        if let Some(frame) = frame {
            self.publish(&frame);
        }
    }

    fn frame(&self, payload: Payload, in_reply_to: Option<&str>) -> Option<String> {
        let kind = payload.message_type();
        let mut envelope = Envelope::new(
            self.next_id(),
            self.clock.unix_ms(),
            Source::Device,
            payload,
        );
        envelope.re = in_reply_to.map(str::to_owned);
        match envelope.encode() {
            Ok(frame) => Some(frame),
            Err(error) => {
                note!("could not write a {} frame: {error}", kind.as_str());
                None
            }
        }
    }

    /// The `error` frame for a frame we could not take. `re` is the sender's own
    /// id when it had a readable one, so it knows which message this answers.
    ///
    /// The two codes are the ones `protocol/fixtures` already uses: `bad_payload`
    /// when the payload is what is wrong, `bad_frame` for anything else.
    fn refuse(&self, failure: &DecodeError) -> Option<String> {
        note!("refused a frame: {failure}");
        let code = match failure.kind() {
            ErrorKind::InvalidPayload => "bad_payload",
            _ => "bad_frame",
        };
        let payload = Payload::Error(ErrorPayload {
            code: code.to_owned(),
            message: failure.to_string(),
            re: None,
        });
        self.frame(payload, failure.id.as_deref())
    }

    fn publish(&self, frame: &str) {
        // Nobody watching is normal: the UI is a page the user may never open.
        let _nobody_listening = self.out.send(frame.to_owned());
    }

    fn next_id(&self) -> String {
        format!("{:08x}", self.next.fetch_add(1, Ordering::Relaxed))
    }

    /// Take the timer. A poisoned lock is recovered: the timer holds no
    /// half-made state worth stopping the device for.
    fn lock(&self) -> std::sync::MutexGuard<'_, Pomodoro> {
        self.timer
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

/// Hand a browser's socket to the hub.
async fn accept_socket(ws: WebSocketUpgrade, State(hub): State<Arc<Hub>>) -> impl IntoResponse {
    ws.max_message_size(MAX_FRAME_BYTES)
        .on_upgrade(move |socket| async move { hub.serve(socket).await })
}
