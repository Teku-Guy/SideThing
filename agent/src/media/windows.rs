//! Windows' media sessions (`Windows.Media.Control`): the player Windows
//! itself shows in its volume flyout. Any app that tells Windows what it
//! plays is covered: the Spotify app, a video in a browser, a media player.
//!
//! Only what Windows offers every program is used. Nothing here talks to a
//! player's own service.

use super::{target_ms, Player, Reading, Refused};
use sidething_protocol::{MediaCommandKind, MediaCommandPayload};
use std::time::{SystemTime, UNIX_EPOCH};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session,
    GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};

/// Windows counts time in steps of 100 nanoseconds.
const TICKS_PER_MS: i64 = 10_000;
/// From Windows' year 1601 to 1970, in those steps.
const EPOCH_GAP_TICKS: i64 = 116_444_736_000_000_000;
/// A position older than this is not counted on from: the player has
/// stopped telling, and a guess a day long would be worse than none.
const TOO_OLD_MS: i64 = 12 * 60 * 60 * 1000;

/// The PC's current media session.
pub struct Sessions {
    manager: Manager,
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
        Ok(Sessions { manager })
    }

    /// The session Windows calls the current one. It has none when nothing
    /// that plays has told it so, and says that as an error.
    fn current(&self) -> Option<Session> {
        self.manager.GetCurrentSession().ok()
    }

    fn reading(session: &Session) -> windows::core::Result<Reading> {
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
        Ok(Reading {
            app_id,
            title: about.Title()?.to_string_lossy(),
            artist: about.Artist()?.to_string_lossy(),
            position_ms,
            duration_ms,
            playing,
            can_seek,
        })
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
        match self.current() {
            Some(session) => Sessions::reading(&session).map(Some).map_err(told),
            None => Ok(None),
        }
    }

    fn act(&mut self, command: &MediaCommandPayload) -> Result<(), Refused> {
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
                let now =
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
            // Per-app volume is Core Audio's, and is not built yet.
            MediaCommandKind::Volume => Err(Refused::Unsupported),
        }
    }
}
