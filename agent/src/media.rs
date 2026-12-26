//! What is playing on this PC. Maps to `media.state` / `media.command`; the
//! rules are under "Media" in protocol/PROTOCOL.md.
//!
//! A [`Player`] is where the facts come from: Windows' media sessions in the
//! real agent (`windows.rs`), a hand-made one in the tests. It is asked on a
//! thread of its own, because Windows answers some of these calls slowly, and
//! the server only ever looks at the last answer.

use sidething_protocol::{MediaCommandKind, MediaCommandPayload, MediaSource, MediaStatePayload};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::Duration;
use tokio::sync::{oneshot, watch};

#[cfg(windows)]
pub mod windows;

/// How often the player is asked.
pub const ASK_EVERY: Duration = Duration::from_millis(500);
/// A state that did not change is sent again this often, so a reader can tell
/// a player that is still there from an agent that fell silent.
pub const SEND_AGAIN_MS: u64 = 5_000;
/// A position this far from where it was expected is a seek, and is sent.
const JUMP_MS: u64 = 1_500;

/// One look at the player, as the operating system gives it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reading {
    /// The player's id on this PC: `Spotify.exe`, `chrome.exe`, or a store
    /// app's `Family_x!App`.
    pub app_id: String,
    pub title: String,
    pub artist: String,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub playing: bool,
    pub can_seek: bool,
}

/// Why a command was not done. The names are the `error` codes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refused {
    NoPlayer,
    Unsupported,
    Failed(String),
}

impl Refused {
    pub fn code(&self) -> &'static str {
        match self {
            Refused::NoPlayer => "no_player",
            Refused::Unsupported => "unsupported",
            Refused::Failed(_) => "failed",
        }
    }
}

/// Where the facts come from and the commands go.
pub trait Player {
    /// The current player, or none. An error is a look that failed.
    fn read(&mut self) -> Result<Option<Reading>, String>;
    fn act(&mut self, command: &MediaCommandPayload) -> Result<(), Refused>;
}

/// A PC that is never asked: the agent builds anywhere, and only Windows
/// has the sessions.
#[cfg(not(windows))]
pub struct Nothing;

#[cfg(not(windows))]
impl Player for Nothing {
    fn read(&mut self) -> Result<Option<Reading>, String> {
        Ok(None)
    }
    fn act(&mut self, _: &MediaCommandPayload) -> Result<(), Refused> {
        Err(Refused::NoPlayer)
    }
}

/// `spotify` for the Spotify app, `pc` for everything else on a PC.
pub fn source_of(app_id: &str) -> MediaSource {
    if app_id.to_ascii_lowercase().contains("spotify") {
        MediaSource::Spotify
    } else {
        MediaSource::Pc
    }
}

/// The player's name as a person would say it.
pub fn app_name(app_id: &str) -> String {
    // A store app is `Family_publisher!App`; a desktop one is its program.
    let last = app_id.rsplit(['!', '\\', '/']).next().unwrap_or(app_id);
    let bare = last
        .strip_suffix(".exe")
        .or_else(|| last.strip_suffix(".EXE"))
        .unwrap_or(last);
    let known = match bare.to_ascii_lowercase().as_str() {
        "msedge" => "Edge",
        "chrome" => "Chrome",
        "firefox" => "Firefox",
        "brave" => "Brave",
        "vlc" => "VLC",
        "spotify" => "Spotify",
        _ => "",
    };
    if !known.is_empty() {
        return known.to_string();
    }
    let mut letters = bare.chars();
    match letters.next() {
        Some(first) => first.to_uppercase().chain(letters).collect(),
        None => String::new(),
    }
}

/// A reading as the frame that reports it.
pub fn state_of(reading: &Reading) -> MediaStatePayload {
    MediaStatePayload {
        source: source_of(&reading.app_id),
        app: app_name(&reading.app_id),
        title: reading.title.clone(),
        artist: reading.artist.clone(),
        position_ms: reading.position_ms,
        duration_ms: reading.duration_ms,
        playing: reading.playing,
        can_seek: reading.can_seek,
        art_url: None,
    }
}

/// Whether `next`, read `since_ms` after `last` was sent, says anything a
/// reader who counts on from `last` does not know already.
pub fn is_news(last: &MediaStatePayload, next: &MediaStatePayload, since_ms: u64) -> bool {
    if since_ms >= SEND_AGAIN_MS {
        return true;
    }
    let same_but_position = MediaStatePayload {
        position_ms: last.position_ms,
        ..next.clone()
    };
    if same_but_position != *last {
        return true;
    }
    let expected = if last.playing {
        last.position_ms.saturating_add(since_ms)
    } else {
        last.position_ms
    };
    expected.abs_diff(next.position_ms) >= JUMP_MS
}

/// A command and where its outcome goes.
type Order = (MediaCommandPayload, oneshot::Sender<Result<(), Refused>>);

/// The server's end: the last state worth sending, and a way to give commands.
#[derive(Clone)]
pub struct Media {
    /// Counted up with every state, so the same state sent again is seen too.
    /// With the state goes the moment it was made.
    state: watch::Receiver<(u64, Option<(MediaStatePayload, u64)>)>,
    orders: mpsc::Sender<Order>,
}

impl Media {
    /// The newest state when it has not been taken through this handle yet.
    pub fn news(&mut self) -> Option<MediaStatePayload> {
        if !self.state.has_changed().unwrap_or(false) {
            return None;
        }
        let (state, _) = self.state.borrow_and_update().1.clone()?;
        Some(state)
    }

    /// The newest state whether or not it was taken before: for a new link.
    /// It may be seconds old, so a playing one is counted on to `now_ms`.
    pub fn latest(&mut self, now_ms: u64) -> Option<MediaStatePayload> {
        let (mut state, made_ms) = self.state.borrow_and_update().1.clone()?;
        if state.playing {
            let on = state
                .position_ms
                .saturating_add(now_ms.saturating_sub(made_ms));
            state.position_ms = match state.duration_ms {
                0 => on,
                length => on.min(length),
            };
        }
        Some(state)
    }

    /// Hand a command to the player. The answer comes when it was tried.
    pub fn order(&self, command: MediaCommandPayload) -> oneshot::Receiver<Result<(), Refused>> {
        let (answer, outcome) = oneshot::channel();
        if let Err(mpsc::SendError((_, answer))) = self.orders.send((command, answer)) {
            let gone = "the media thread has stopped".to_string();
            let _ = answer.send(Err(Refused::Failed(gone)));
        }
        outcome
    }
}

/// What the thread remembers between two looks.
struct Watcher {
    sent: Option<(MediaStatePayload, u64)>,
    count: u64,
    said: String,
}

impl Watcher {
    /// Decide what one look is worth, and publish it.
    fn take(
        &mut self,
        looked: Result<Option<Reading>, String>,
        now_ms: u64,
        out: &watch::Sender<(u64, Option<(MediaStatePayload, u64)>)>,
        say: &dyn Fn(&str),
    ) {
        let next = match looked {
            Ok(Some(reading)) => Some(state_of(&reading)),
            // The player went away: say once more what it showed, stopped.
            Ok(None) => match self.sent.take() {
                Some((last, _)) => {
                    self.count += 1;
                    let stopped = MediaStatePayload {
                        playing: false,
                        ..last
                    };
                    out.send_replace((self.count, Some((stopped, now_ms))));
                    return;
                }
                None => return,
            },
            Err(problem) => {
                // The same trouble every half second would fill the log.
                if problem != self.said {
                    say(&format!("media: {problem}"));
                    self.said = problem;
                }
                return;
            }
        };
        self.said.clear();
        let Some(next) = next else { return };
        let news = match &self.sent {
            Some((last, at)) => is_news(last, &next, now_ms.saturating_sub(*at)),
            None => true,
        };
        if news {
            self.count += 1;
            self.sent = Some((next.clone(), now_ms));
            out.send_replace((self.count, Some((next, now_ms))));
        }
    }
}

/// Start asking a player, on a thread of its own, until every [`Media`] is
/// dropped. `open` runs on that thread, because Windows ties a media session
/// to the thread that asked for it. A player that cannot be opened is said
/// once, and then there is simply never anything playing.
pub fn start<P: Player>(
    open: impl FnOnce() -> Result<P, String> + Send + 'static,
    now_ms: impl Fn() -> u64 + Send + 'static,
    say: impl Fn(&str) + Send + 'static,
    every: Duration,
) -> Media {
    let (out, state) = watch::channel((0, None));
    let (orders, inbox) = mpsc::channel::<Order>();
    let run = move || {
        let mut player = match open() {
            Ok(player) => player,
            Err(problem) => {
                say(&format!("media: not available: {problem}"));
                // Commands still get an answer, for as long as anyone asks.
                while let Ok((_, answer)) = inbox.recv() {
                    let _ = answer.send(Err(Refused::NoPlayer));
                }
                return;
            }
        };
        let mut watcher = Watcher {
            sent: None,
            count: 0,
            said: String::new(),
        };
        loop {
            watcher.take(player.read(), now_ms(), &out, &say);
            match inbox.recv_timeout(every) {
                Ok((command, answer)) => {
                    let _ = answer.send(player.act(&command));
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
    };
    if let Err(error) = std::thread::Builder::new().name("media".into()).spawn(run) {
        // Nothing is asked then, and `order` answers that the thread is gone.
        let _ = error;
    }
    Media { state, orders }
}

/// The new position a `seek` or `skip_seconds` asks for, in milliseconds, or
/// none when the command is not one of the two or carries no usable number.
pub fn target_ms(command: &MediaCommandPayload, now_ms: u64, duration_ms: u64) -> Option<u64> {
    let value = command.value.filter(|value| value.is_finite())?;
    let wanted = match command.command {
        MediaCommandKind::Seek => value,
        MediaCommandKind::SkipSeconds => now_ms as f64 + value * 1000.0,
        _ => return None,
    };
    let top = if duration_ms > 0 {
        duration_ms as f64
    } else {
        f64::MAX
    };
    Some(wanted.clamp(0.0, top) as u64)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    fn reading() -> Reading {
        Reading {
            app_id: "Spotify.exe".to_string(),
            title: "Song".to_string(),
            artist: "Band".to_string(),
            position_ms: 10_000,
            duration_ms: 200_000,
            playing: true,
            can_seek: true,
        }
    }

    fn command(kind: MediaCommandKind, value: Option<f64>) -> MediaCommandPayload {
        MediaCommandPayload {
            source: MediaSource::Pc,
            command: kind,
            value,
        }
    }

    #[test]
    fn the_app_is_named_as_a_person_would_say_it() {
        assert_eq!(app_name("Spotify.exe"), "Spotify");
        assert_eq!(app_name("chrome.exe"), "Chrome");
        assert_eq!(app_name("MSEdge"), "Edge");
        assert_eq!(
            app_name("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"),
            "Spotify"
        );
        assert_eq!(app_name("C:\\Tools\\foobar2000.exe"), "Foobar2000");
        assert_eq!(app_name(""), "");
    }

    #[test]
    fn only_the_spotify_app_is_the_spotify_source() {
        assert_eq!(source_of("Spotify.exe"), MediaSource::Spotify);
        assert_eq!(
            source_of("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"),
            MediaSource::Spotify
        );
        assert_eq!(source_of("chrome.exe"), MediaSource::Pc);
    }

    #[test]
    fn a_track_that_just_plays_on_is_not_news_until_five_seconds_are_up() {
        let last = state_of(&reading());
        let mut next = last.clone();
        next.position_ms = 12_000;
        assert!(!is_news(&last, &next, 2_000));
        assert!(!is_news(&last, &next, 2_900), "a little late is no seek");
        assert!(is_news(&last, &next, SEND_AGAIN_MS));
    }

    #[test]
    fn a_seek_a_pause_and_a_new_title_are_news() {
        let last = state_of(&reading());
        let seek = MediaStatePayload {
            position_ms: 90_000,
            ..last.clone()
        };
        assert!(is_news(&last, &seek, 500));
        let pause = MediaStatePayload {
            playing: false,
            ..last.clone()
        };
        assert!(is_news(&last, &pause, 500));
        let title = MediaStatePayload {
            title: "Other".to_string(),
            ..last.clone()
        };
        assert!(is_news(&last, &title, 500));
        // Paused, the position is expected to stand still.
        let moved = MediaStatePayload {
            position_ms: pause.position_ms + 2_000,
            ..pause.clone()
        };
        assert!(is_news(&pause, &moved, 500));
        assert!(!is_news(&pause, &pause.clone(), 500));
    }

    #[test]
    fn a_seek_and_a_skip_are_kept_inside_the_track() {
        let seek = |value| target_ms(&command(MediaCommandKind::Seek, value), 10_000, 200_000);
        assert_eq!(seek(Some(30_000.0)), Some(30_000));
        assert_eq!(seek(Some(-5.0)), Some(0));
        assert_eq!(seek(Some(999_999.0)), Some(200_000));
        assert_eq!(seek(None), None);
        assert_eq!(seek(Some(f64::NAN)), None);
        let skip = |value| target_ms(&command(MediaCommandKind::SkipSeconds, value), 10_000, 0);
        assert_eq!(skip(Some(15.0)), Some(25_000));
        assert_eq!(skip(Some(-30.0)), Some(0));
        let other = command(MediaCommandKind::Next, Some(1.0));
        assert_eq!(target_ms(&other, 0, 0), None);
    }

    /// A player the test fills in.
    #[derive(Clone, Default)]
    struct Fake {
        now: Arc<Mutex<Option<Reading>>>,
        got: Arc<Mutex<Vec<MediaCommandKind>>>,
    }

    impl Player for Fake {
        fn read(&mut self) -> Result<Option<Reading>, String> {
            Ok(self.now.lock().unwrap().clone())
        }
        fn act(&mut self, command: &MediaCommandPayload) -> Result<(), Refused> {
            if command.command == MediaCommandKind::Volume {
                return Err(Refused::Unsupported);
            }
            self.got.lock().unwrap().push(command.command);
            Ok(())
        }
    }

    fn until<T>(mut look: impl FnMut() -> Option<T>) -> T {
        for _ in 0..400 {
            if let Some(found) = look() {
                return found;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        panic!("it never came");
    }

    #[test]
    fn the_thread_reports_a_player_its_changes_and_its_going_away() {
        let fake = Fake::default();
        let player = fake.clone();
        let quick = Duration::from_millis(5);
        let mut media = start(move || Ok(player), || 0, |_: &str| {}, quick);
        std::thread::sleep(Duration::from_millis(30));
        assert_eq!(media.news(), None, "nothing plays yet");

        *fake.now.lock().unwrap() = Some(reading());
        let first = until(|| media.news());
        assert_eq!(first.title, "Song");
        assert_eq!(first.app, "Spotify");
        assert_eq!(media.news(), None, "the same state is not news");
        let later = media.latest(4_000).expect("a new link gets it");
        assert_eq!(later.position_ms, first.position_ms + 4_000, "counted on");
        assert_eq!(later.title, first.title);

        fake.now.lock().unwrap().as_mut().unwrap().title = "Next".to_string();
        assert_eq!(until(|| media.news()).title, "Next");

        *fake.now.lock().unwrap() = None;
        let last = until(|| media.news());
        assert_eq!((last.title.as_str(), last.playing), ("Next", false));
    }

    #[test]
    fn a_command_reaches_the_player_and_a_refusal_comes_back() {
        let fake = Fake::default();
        let player = fake.clone();
        let quick = Duration::from_millis(5);
        let media = start(move || Ok(player), || 0, |_: &str| {}, quick);
        let done = media.order(command(MediaCommandKind::Next, None));
        assert_eq!(done.blocking_recv().unwrap(), Ok(()));
        assert_eq!(*fake.got.lock().unwrap(), vec![MediaCommandKind::Next]);
        let refused = media.order(command(MediaCommandKind::Volume, Some(0.5)));
        assert_eq!(refused.blocking_recv().unwrap(), Err(Refused::Unsupported));
    }

    #[test]
    fn a_player_that_cannot_be_opened_answers_no_player() {
        let said = Arc::new(Mutex::new(Vec::<String>::new()));
        let keep = Arc::clone(&said);
        let media = start(
            || Err::<Fake, String>("no media sessions here".to_string()),
            || 0,
            move |line: &str| keep.lock().unwrap().push(line.to_string()),
            Duration::from_millis(5),
        );
        let answer = media.order(command(MediaCommandKind::PlayPause, None));
        assert_eq!(answer.blocking_recv().unwrap(), Err(Refused::NoPlayer));
        assert_eq!(said.lock().unwrap().len(), 1);
    }
}
