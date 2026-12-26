//! Windows' media sessions (`Windows.Media.Control`): the player Windows
//! itself shows in its volume flyout. Any app that tells Windows what it
//! plays is covered: the Spotify app, a video in a browser, a media player.
//!
//! Only what Windows offers every program is used. Nothing here talks to a
//! player's own service.

use super::{target_ms, volume_pct, Art, Player, Reading, Refused, ART_MAX_BYTES};
use sidething_protocol::{MediaCommandKind, MediaCommandPayload};
use std::time::{SystemTime, UNIX_EPOCH};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionMediaProperties as About,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::DataReader;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eMultimedia, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED,
};

/// Windows counts time in steps of 100 nanoseconds.
const TICKS_PER_MS: i64 = 10_000;
/// From Windows' year 1601 to 1970, in those steps.
const EPOCH_GAP_TICKS: i64 = 116_444_736_000_000_000;
/// A position older than this is not counted on from: the player has
/// stopped telling, and a guess a day long would be worse than none.
const TOO_OLD_MS: i64 = 12 * 60 * 60 * 1000;

/// The cover is asked for on the first looks at a track, because players
/// often give it a moment after the title, and then this often.
const COVER_EVERY_LOOKS: u32 = 20;
const COVER_FIRST_LOOKS: u32 = 4;

/// The PC's current media session.
pub struct Sessions {
    manager: Manager,
    /// The track the cover below belongs to, as app, title and artist.
    track: (String, String, String),
    /// How often this track has been looked at.
    looks: u32,
    cover: Option<Art>,
    /// Looks to go until memory that was only needed once is handed back,
    /// or none when there is nothing to hand back.
    settle_in: Option<u32>,
    /// The PC's sound output, as it was when last asked for.
    output: Option<IAudioEndpointVolume>,
    /// Looks since the output was asked for. The person may have plugged
    /// headphones in, and then another one is the PC's output.
    output_looks: u32,
}

/// The output is asked for again this often.
const OUTPUT_EVERY_LOOKS: u32 = 10;

/// The volume control of the output Windows plays through by default.
fn default_output() -> windows::core::Result<IAudioEndpointVolume> {
    // SAFETY: plain COM calls with no pointers of ours. The thread may be
    // in an apartment already, which `CoInitializeEx` then says and which
    // is fine.
    unsafe {
        let _already = CoInitializeEx(None, COINIT_MULTITHREADED);
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = devices.GetDefaultAudioEndpoint(eRender, eMultimedia)?;
        device.Activate(CLSCTX_ALL, None)
    }
}

/// Looks after opening the sessions, or reading a new cover, before memory
/// is handed back: by then what was loaded for it has been used.
const SETTLE_LOOKS: u32 = 6;

/// Hand the memory this program is not using right now back to Windows.
/// Opening the media sessions and reading a picture each touch a lot of
/// memory once; without this it stays counted against the agent for good.
/// What is needed again is simply given back as it is touched.
fn settle() {
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, SetProcessWorkingSetSize};
    // SAFETY: the handle is this process's own pseudo handle, which is
    // always valid, and both sizes at their maximum only ask for a trim.
    unsafe {
        SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX);
    }
}

fn told(error: windows::core::Error) -> String {
    format!("Windows said {:#010x}", error.code().0)
}

fn ms(ticks: i64) -> u64 {
    u64::try_from(ticks / TICKS_PER_MS).unwrap_or(0)
}

fn now_ticks() -> i64 {
    let since = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    i64::try_from(since.as_nanos() / 100).unwrap_or(i64::MAX) + EPOCH_GAP_TICKS
}

impl Sessions {
    /// Ask Windows for its media sessions. Call it on the thread that will
    /// go on using it.
    pub fn open() -> Result<Sessions, String> {
        let manager = Manager::RequestAsync()
            .and_then(|asked| asked.join())
            .map_err(told)?;
        Ok(Sessions {
            manager,
            track: Default::default(),
            looks: 0,
            cover: None,
            settle_in: Some(SETTLE_LOOKS),
            output: None,
            output_looks: 0,
        })
    }

    /// The session Windows calls the current one. It has none when nothing
    /// that plays has told it so, and says that as an error.
    fn current(&self) -> Option<Session> {
        self.manager.GetCurrentSession().ok()
    }

    /// The PC's output, asked for anew every few looks.
    fn output(&mut self) -> Option<&IAudioEndpointVolume> {
        if self.output.is_none() || self.output_looks >= OUTPUT_EVERY_LOOKS {
            self.output = default_output().ok();
            self.output_looks = 0;
        }
        self.output_looks += 1;
        self.output.as_ref()
    }

    /// The picture the player gave Windows for this track, if it gave one
    /// that can be sent. Reading it is the slow part of a look.
    fn cover(about: &About) -> windows::core::Result<Option<Art>> {
        let stream = about.Thumbnail()?.OpenReadAsync()?.join()?;
        let size = stream.Size()?;
        if size == 0 || size > ART_MAX_BYTES as u64 {
            return Ok(None);
        }
        let size = u32::try_from(size).unwrap_or(0);
        let reader = DataReader::CreateDataReader(&stream)?;
        let got = reader.LoadAsync(size)?.join()?;
        let mut bytes = vec![0u8; got as usize];
        reader.ReadBytes(&mut bytes)?;
        Ok(Art::of(bytes))
    }

    /// The cover of the track that plays, asked for only now and then.
    fn cover_of(&mut self, track: (String, String, String), about: &About) -> Option<Art> {
        if self.track != track {
            self.track = track;
            self.looks = 0;
            self.cover = None;
        }
        if self.looks < COVER_FIRST_LOOKS || self.looks.is_multiple_of(COVER_EVERY_LOOKS) {
            // No picture, or one that cannot be read, keeps the one before:
            // a player that is between two tracks has none for a moment.
            if let Ok(Some(cover)) = Sessions::cover(about) {
                if self.cover.as_ref() != Some(&cover) {
                    self.settle_in = Some(SETTLE_LOOKS);
                }
                self.cover = Some(cover);
            }
        }
        self.looks = self.looks.saturating_add(1);
        self.cover.clone()
    }

    fn reading(session: &Session) -> windows::core::Result<(Reading, About)> {
        let app_id = session.SourceAppUserModelId()?.to_string_lossy();
        let about = session.TryGetMediaPropertiesAsync()?.join()?;
        let timeline = session.GetTimelineProperties()?;
        let info = session.GetPlaybackInfo()?;
        let playing = info.PlaybackStatus()? == Status::Playing;
        let can_seek = info.Controls()?.IsPlaybackPositionEnabled()?;

        let start = timeline.StartTime()?.duration;
        let duration_ms = ms(timeline.EndTime()?.duration - start);
        let mut position_ms = ms(timeline.Position()?.duration - start);
        // Many players tell their position only when it jumps, so a playing
        // one is counted on from when it last told.
        let told_at = timeline.LastUpdatedTime()?.universal_time;
        let since_ms = (now_ticks() - told_at) / TICKS_PER_MS;
        if playing && told_at > 0 && (0..TOO_OLD_MS).contains(&since_ms) {
            position_ms += u64::try_from(since_ms).unwrap_or(0);
        }
        if duration_ms > 0 {
            position_ms = position_ms.min(duration_ms);
        }
        let reading = Reading {
            app_id,
            title: about.Title()?.to_string_lossy(),
            artist: about.Artist()?.to_string_lossy(),
            position_ms,
            duration_ms,
            playing,
            can_seek,
            art: None,
        };
        Ok((reading, about))
    }
}

/// A `Try...Async` call's outcome: Windows' own error, or a player that
/// answered "no".
fn done(tried: windows::core::Result<bool>) -> Result<(), Refused> {
    match tried {
        Ok(true) => Ok(()),
        Ok(false) => Err(Refused::Failed("the player did not take it".to_string())),
        Err(error) => Err(Refused::Failed(told(error))),
    }
}

impl Player for Sessions {
    fn read(&mut self) -> Result<Option<Reading>, String> {
        self.settle_in = match self.settle_in {
            Some(0) => {
                settle();
                None
            }
            left => left.map(|looks| looks - 1),
        };
        match self.current() {
            Some(session) => {
                let (mut reading, about) = Sessions::reading(&session).map_err(told)?;
                let track = (
                    reading.app_id.clone(),
                    reading.title.clone(),
                    reading.artist.clone(),
                );
                reading.art = self.cover_of(track, &about);
                Ok(Some(reading))
            }
            None => Ok(None),
        }
    }

    /// How loud the PC's output is set, in hundredths.
    fn volume(&mut self) -> Option<u8> {
        let output = self.output()?;
        // SAFETY: a COM call on an interface this thread holds.
        let level = unsafe { output.GetMasterVolumeLevelScalar() }.ok()?;
        Some((level.clamp(0.0, 1.0) * 100.0).round() as u8)
    }

    fn act(&mut self, command: &MediaCommandPayload) -> Result<(), Refused> {
        // The whole PC's volume, as its own volume keys set it. It is the
        // PC's and not a player's, so it is set with nothing playing too.
        if command.command == MediaCommandKind::Volume {
            let level = volume_pct(command).ok_or(Refused::Unsupported)?;
            self.output = default_output().ok();
            self.output_looks = 0;
            let output = self.output.as_ref().ok_or(Refused::Unsupported)?;
            let level = f32::from(level) / 100.0;
            // SAFETY: a COM call on an interface this thread holds; the
            // null pointer says nobody in particular made the change.
            return unsafe { output.SetMasterVolumeLevelScalar(level, std::ptr::null()) }
                .map_err(|error| Refused::Failed(told(error)));
        }
        let session = self.current().ok_or(Refused::NoPlayer)?;
        match command.command {
            MediaCommandKind::PlayPause => done(
                session
                    .TryTogglePlayPauseAsync()
                    .and_then(|asked| asked.join()),
            ),
            MediaCommandKind::Next => {
                done(session.TrySkipNextAsync().and_then(|asked| asked.join()))
            }
            MediaCommandKind::Prev => done(
                session
                    .TrySkipPreviousAsync()
                    .and_then(|asked| asked.join()),
            ),
            MediaCommandKind::Seek | MediaCommandKind::SkipSeconds => {
                let (now, _) =
                    Sessions::reading(&session).map_err(|error| Refused::Failed(told(error)))?;
                if !now.can_seek {
                    return Err(Refused::Unsupported);
                }
                let target = target_ms(command, now.position_ms, now.duration_ms)
                    .ok_or(Refused::Unsupported)?;
                let start = session
                    .GetTimelineProperties()
                    .and_then(|timeline| timeline.StartTime())
                    .map(|start| start.duration)
                    .unwrap_or(0);
                let ticks = i64::try_from(target)
                    .unwrap_or(i64::MAX)
                    .saturating_mul(TICKS_PER_MS)
                    .saturating_add(start);
                done(
                    session
                        .TryChangePlaybackPositionAsync(ticks)
                        .and_then(|asked| asked.join()),
                )
            }
            // Done above, before a player was asked for.
            MediaCommandKind::Volume => Err(Refused::Unsupported),
        }
    }
}
