//! What is playing on this PC. Maps to `media.state` / `media.command`; the
//! rules are under "Media" in protocol/PROTOCOL.md.
//!
//! A [`Player`] is where the facts come from: Windows' media sessions in the
//! real agent (`windows.rs`), a hand-made one in the tests. It is asked on a
//! thread of its own, because Windows answers some of these calls slowly, and
//! the server only ever looks at the last answer.

use sidething_protocol::{
    MediaArtPayload, MediaCommandKind, MediaCommandPayload, MediaSource, MediaStatePayload,
};
use std::hash::{Hash, Hasher};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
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

/// A cover is sent in pieces of this many bytes, which base64 makes a third
/// longer: well inside a frame's 64 KiB.
pub const ART_PIECE_BYTES: usize = 32 * 1024;
/// A cover larger than this is not sent at all.
pub const ART_MAX_BYTES: usize = 512 * 1024;

/// A cover picture as the player gave it to the operating system.
#[derive(Debug, Clone)]
pub struct Art {
    /// 16 hex characters made from the bytes: the same picture, the same key.
    pub key: String,
    pub mime: &'static str,
    pub bytes: Arc<[u8]>,
}

impl PartialEq for Art {
    fn eq(&self, other: &Art) -> bool {
        self.key == other.key
    }
}

impl Eq for Art {}

impl Art {
    /// A picture that can be sent: a JPEG or a PNG of no more than
    /// [`ART_MAX_BYTES`]. Anything else is no cover.
    pub fn of(bytes: Vec<u8>) -> Option<Art> {
        let mime = match bytes.as_slice() {
            [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
            [0x89, b'P', b'N', b'G', ..] => "image/png",
            _ => return None,
        };
        if bytes.len() > ART_MAX_BYTES {
            return None;
        }
        // Not a secret and not kept: it only has to tell two covers apart.
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        bytes.hash(&mut hasher);
        Some(Art {
            key: format!("{:016x}", hasher.finish()),
            mime,
            bytes: bytes.into(),
        })
    }

    /// The picture as the frames that carry it, in order.
    pub fn pieces(&self) -> Vec<MediaArtPayload> {
        let chunks: Vec<&[u8]> = self.bytes.chunks(ART_PIECE_BYTES).collect();
        let parts = u32::try_from(chunks.len()).unwrap_or(u32::MAX);
        let piece = |(part, chunk): (usize, &&[u8])| MediaArtPayload {
            key: self.key.clone(),
            mime: self.mime.to_string(),
            part: u32::try_from(part).unwrap_or(u32::MAX),
            parts,
            data: base64(chunk),
        };
        chunks.iter().enumerate().map(piece).collect()
    }
}

/// Standard base64, with padding.
pub fn base64(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut text = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for three in bytes.chunks(3) {
        let first = three[0];
        let second = three.get(1).copied().unwrap_or(0);
        let third = three.get(2).copied().unwrap_or(0);
        let all = u32::from(first) << 16 | u32::from(second) << 8 | u32::from(third);
        let letter = |shift: u32| char::from(LETTERS[(all >> shift & 63) as usize]);
        text.push(letter(18));
        text.push(letter(12));
        text.push(if three.len() > 1 { letter(6) } else { '=' });
        text.push(if three.len() > 2 { letter(0) } else { '=' });
    }
    text
}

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
    /// The cover, when the player gave one that can be sent.
    pub art: Option<Art>,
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
    /// Do a command. `volume` is the PC's, so it is done with or without a
    /// player.
    fn act(&mut self, command: &MediaCommandPayload) -> Result<(), Refused>;
    /// The PC's output volume in hundredths, 0 to 100, or none when nobody
    /// can tell. Whole numbers, so a level that wobbles in its last digit is
    /// not news. It is the PC's, so it is asked whether or not anything plays.
    fn volume(&mut self) -> Option<u8> {
        None
    }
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
        art_url: reading.art.as_ref().map(|art| format!("art:{}", art.key)),
    }
}

/// The level a `volume` command asks for, in hundredths, or none when it
/// carries no usable number. A value outside 0 to 1 is the nearest end.
pub fn volume_pct(command: &MediaCommandPayload) -> Option<u8> {
    let value = command.value.filter(|value| value.is_finite())?;
    Some((value.clamp(0.0, 1.0) * 100.0).round() as u8)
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
    /// The PC's volume in hundredths, while somebody watches and it is known.
    volume: watch::Receiver<Option<u8>>,
    orders: mpsc::Sender<Order>,
    /// The cover of the newest state that has one.
    art: Arc<Mutex<Option<Art>>>,
    /// How many are watching. The player is asked only while it is not 0.
    watchers: Arc<AtomicUsize>,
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

    /// The PC's volume, 0 to 1, when it has not been taken through this
    /// handle yet.
    pub fn volume_news(&mut self) -> Option<f64> {
        if !self.volume.has_changed().unwrap_or(false) {
            return None;
        }
        self.volume_latest()
    }

    /// The PC's volume, 0 to 1, whether or not it was taken before.
    pub fn volume_latest(&mut self) -> Option<f64> {
        let pct = (*self.volume.borrow_and_update())?;
        Some(f64::from(pct.min(100)) / 100.0)
    }

    /// Have the player asked for as long as the answer is held: a trusted
    /// link holds one.
    pub fn watch(&self) -> Watching {
        self.watchers.fetch_add(1, Ordering::SeqCst);
        Watching(Arc::clone(&self.watchers))
    }

    /// The cover a state names as `art:<key>`, while it is still the newest.
    pub fn art(&self, art_url: &str) -> Option<Art> {
        let key = art_url.strip_prefix("art:")?;
        let art = self
            .art
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        art.as_ref().filter(|art| art.key == key).cloned()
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
        art: &Mutex<Option<Art>>,
        say: &dyn Fn(&str),
    ) {
        let next = match looked {
            Ok(Some(reading)) => {
                // Before the state that names it, so a link always finds it.
                if let Some(cover) = &reading.art {
                    let mut kept = art.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
                    if kept.as_ref() != Some(cover) {
                        *kept = Some(cover.clone());
                    }
                }
                Some(state_of(&reading))
            }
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

/// Start a thread that asks a player, until every [`Media`] is dropped. It
/// asks only while somebody watches (see [`Media::watch`]): the player is
/// opened when the first watcher comes and let go when the last one leaves,
/// because holding it costs memory all day for a device that is seldom there.
/// `open` runs on that thread, because Windows ties a media session to the
/// thread that asked for it. A player that cannot be opened is said once,
/// and then nothing plays until the watchers have all left and come again.
pub fn start<P: Player>(
    open: impl Fn() -> Result<P, String> + Send + 'static,
    now_ms: impl Fn() -> u64 + Send + 'static,
    say: impl Fn(&str) + Send + 'static,
    every: Duration,
) -> Media {
    let (out, state) = watch::channel((0, None));
    let (level_out, volume) = watch::channel(None);
    let (orders, inbox) = mpsc::channel::<Order>();
    let art = Arc::new(Mutex::new(None));
    let kept = Arc::clone(&art);
    let watchers = Arc::new(AtomicUsize::new(0));
    let watched = Arc::clone(&watchers);
    let run = move || {
        let mut player: Option<P> = None;
        // Whether opening was tried for the watchers that are there now.
        let mut tried = false;
        let mut watcher = Watcher {
            sent: None,
            count: 0,
            said: String::new(),
        };
        loop {
            if watched.load(Ordering::SeqCst) == 0 {
                // Nobody watches: let the player go, and forget what it said.
                if player.take().is_some() || watcher.sent.is_some() {
                    watcher.sent = None;
                    watcher.count += 1;
                    out.send_replace((watcher.count, None));
                    *kept.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = None;
                }
                level_out.send_if_modified(|level| level.take().is_some());
                tried = false;
            } else if player.is_none() && !tried {
                tried = true;
                match open() {
                    Ok(opened) => player = Some(opened),
                    Err(problem) => say(&format!("media: not available: {problem}")),
                }
            }
            if let Some(player) = &mut player {
                watcher.take(player.read(), now_ms(), &out, &kept, &say);
                // A level nobody can tell for a moment is not a change: the
                // last one stays.
                if let Some(now) = player.volume() {
                    level_out.send_if_modified(|level| level.replace(now) != Some(now));
                }
            }
            match inbox.recv_timeout(every) {
                Ok((command, answer)) => {
                    let outcome = match &mut player {
                        Some(player) => player.act(&command),
                        None => Err(Refused::NoPlayer),
                    };
                    let _ = answer.send(outcome);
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
    Media {
        state,
        volume,
        orders,
        art,
        watchers,
    }
}

/// While one of these is held, the player is asked.
pub struct Watching(Arc<AtomicUsize>);

impl Drop for Watching {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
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

    fn reading() -> Reading {
        Reading {
            app_id: "Spotify.exe".to_string(),
            title: "Song".to_string(),
            artist: "Band".to_string(),
            position_ms: 10_000,
            duration_ms: 200_000,
            playing: true,
            can_seek: true,
            art: None,
        }
    }

    #[test]
    fn a_volume_command_is_kept_in_range() {
        let level = |value| volume_pct(&command(MediaCommandKind::Volume, value));
        assert_eq!(level(Some(0.5)), Some(50));
        assert_eq!(level(Some(0.004)), Some(0));
        assert_eq!(level(Some(7.0)), Some(100));
        assert_eq!(level(Some(-1.0)), Some(0));
        assert_eq!(level(None), None);
        assert_eq!(level(Some(f64::NAN)), None);
    }

    #[test]
    fn the_pcs_volume_is_told_with_nothing_playing_and_set_without_a_player() {
        let fake = Fake::default();
        *fake.level.lock().unwrap() = Some(37);
        let mut media = start(fake.opener(), || 0, |_: &str| {}, Duration::from_millis(5));
        assert_eq!(media.volume_latest(), None);
        let watching = media.watch();
        assert_eq!(until(|| media.volume_news()), 0.37);
        // Told once, and then only when it changes.
        std::thread::sleep(Duration::from_millis(40));
        assert_eq!(media.volume_news(), None);
        assert_eq!(media.volume_latest(), Some(0.37));
        assert!(media.latest(0).is_none());
        let set = media.order(command(MediaCommandKind::Volume, Some(0.5)));
        assert_eq!(set.blocking_recv().unwrap(), Ok(()));
        assert_eq!(until(|| media.volume_news()), 0.5);
        // Nobody watches: the level is forgotten with the player.
        drop(watching);
        until(|| media.volume_latest().is_none().then_some(()));
    }

    #[test]
    fn a_cover_is_a_jpeg_or_a_png_named_by_its_bytes_and_cut_into_pieces() {
        let mut jpeg = vec![0xFF, 0xD8, 0xFF, 0xE0];
        jpeg.resize(ART_PIECE_BYTES * 2 + 5, 7);
        let art = Art::of(jpeg.clone()).expect("a jpeg");
        assert_eq!(art.mime, "image/jpeg");
        assert_eq!(art.key.len(), 16);
        assert_eq!(
            Art::of(jpeg.clone()).unwrap().key,
            art.key,
            "the same bytes"
        );
        let pieces = art.pieces();
        assert_eq!(pieces.len(), 3);
        assert!(pieces
            .iter()
            .all(|piece| piece.parts == 3 && piece.key == art.key));
        assert_eq!(pieces[2].part, 2);
        assert_eq!(pieces[2].data, base64(&[7, 7, 7, 7, 7]));
        assert!(pieces[0].data.len() < 48 * 1024, "inside a frame");

        assert_eq!(
            Art::of(vec![0x89, b'P', b'N', b'G', 1]).unwrap().mime,
            "image/png"
        );
        assert_eq!(Art::of(b"GIF89a".to_vec()), None, "not a kind that is sent");
        jpeg.resize(ART_MAX_BYTES + 1, 7);
        assert_eq!(Art::of(jpeg), None, "too large");
    }

    #[test]
    fn base64_is_the_standard_one() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
        assert_eq!(base64(&[0xFB, 0xFF]), "+/8=");
    }

    #[test]
    fn a_state_names_its_cover_and_the_handle_gives_it_out() {
        let fake = Fake::default();
        let mut media = start(fake.opener(), || 0, |_: &str| {}, Duration::from_millis(5));
        let _watching = media.watch();
        let cover = Art::of(vec![0xFF, 0xD8, 0xFF, 1, 2, 3]).unwrap();
        *fake.now.lock().unwrap() = Some(Reading {
            art: Some(cover.clone()),
            ..reading()
        });
        let state = until(|| media.news());
        let named = state.art_url.expect("the cover is named");
        assert_eq!(named, format!("art:{}", cover.key));
        assert_eq!(media.art(&named).unwrap().bytes, cover.bytes);
        assert_eq!(media.art("art:0000000000000000"), None, "another one");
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
        /// The PC's volume, or none on a PC whose volume nobody can reach.
        level: Arc<Mutex<Option<u8>>>,
        /// How often the thread opened this player.
        opened: Arc<AtomicUsize>,
    }

    impl Fake {
        /// What the thread opens the player with, counting each time.
        fn opener(&self) -> impl Fn() -> Result<Fake, String> + Send + 'static {
            let fake = self.clone();
            move || {
                fake.opened.fetch_add(1, Ordering::SeqCst);
                Ok(fake.clone())
            }
        }
    }

    impl Player for Fake {
        fn read(&mut self) -> Result<Option<Reading>, String> {
            Ok(self.now.lock().unwrap().clone())
        }
        fn act(&mut self, command: &MediaCommandPayload) -> Result<(), Refused> {
            if command.command == MediaCommandKind::Volume {
                let mut level = self.level.lock().unwrap();
                if level.is_none() {
                    return Err(Refused::Unsupported);
                }
                *level = volume_pct(command);
                return Ok(());
            }
            self.got.lock().unwrap().push(command.command);
            Ok(())
        }
        fn volume(&mut self) -> Option<u8> {
            *self.level.lock().unwrap()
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
        let quick = Duration::from_millis(5);
        let mut media = start(fake.opener(), || 0, |_: &str| {}, quick);
        let watching = media.watch();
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

        // With nobody watching the player is let go, and what it said with it.
        *fake.now.lock().unwrap() = Some(reading());
        assert_eq!(until(|| media.news()).title, "Song");
        let opened = fake.opened.load(Ordering::SeqCst);
        drop(watching);
        until(|| media.latest(0).is_none().then_some(()));
        let _again = media.watch();
        assert_eq!(until(|| media.news()).title, "Song");
        assert_eq!(
            fake.opened.load(Ordering::SeqCst),
            opened + 1,
            "opened anew"
        );
    }

    #[test]
    fn a_command_reaches_the_player_and_a_refusal_comes_back() {
        let fake = Fake::default();
        let quick = Duration::from_millis(5);
        let media = start(fake.opener(), || 0, |_: &str| {}, quick);
        // Nobody watches yet: there is no player to give a command to.
        let early = media.order(command(MediaCommandKind::Next, None));
        assert_eq!(early.blocking_recv().unwrap(), Err(Refused::NoPlayer));
        let _watching = media.watch();
        std::thread::sleep(Duration::from_millis(40));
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
        let _watching = media.watch();
        std::thread::sleep(Duration::from_millis(40));
        let answer = media.order(command(MediaCommandKind::PlayPause, None));
        assert_eq!(answer.blocking_recv().unwrap(), Err(Refused::NoPlayer));
        assert_eq!(said.lock().unwrap().len(), 1);
    }
}
