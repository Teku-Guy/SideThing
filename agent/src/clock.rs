//! The PC's time, which the agent's `hello` carries so the Car Thing can set
//! its own clock: it has no internet and may have no battery behind its clock.

use std::time::{SystemTime, UNIX_EPOCH};

/// Behind an interface so the tests can say what time it is.
pub trait Clock: Send + Sync {
    /// Unix milliseconds.
    fn now_ms(&self) -> u64;
    /// Minutes the local time is ahead of UTC right now, negative west of it.
    /// None when that cannot be told: the `hello` then leaves the field out,
    /// which is better than sending a zone the PC is not in.
    fn utc_offset_min(&self) -> Option<i32>;
}

/// The clock and time zone Windows is set to.
pub struct SystemClock;

impl Clock for SystemClock {
    fn now_ms(&self) -> u64 {
        let since = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        u64::try_from(since.as_millis()).unwrap_or(u64::MAX)
    }

    fn utc_offset_min(&self) -> Option<i32> {
        local_offset_min()
    }
}

#[cfg(windows)]
fn local_offset_min() -> Option<i32> {
    use windows_sys::Win32::System::Time::{GetTimeZoneInformation, TIME_ZONE_INFORMATION};

    let mut zone = TIME_ZONE_INFORMATION::default();
    // SAFETY: `zone` is a whole TIME_ZONE_INFORMATION that this call may write
    // to, and nothing else holds it while the call runs.
    let state = unsafe { GetTimeZoneInformation(&mut zone) };
    offset_from(state, zone.Bias, zone.StandardBias, zone.DaylightBias)
}

/// The agent is Windows-only in v1. Elsewhere the offset is not looked up,
/// and none is sent.
#[cfg(not(windows))]
fn local_offset_min() -> Option<i32> {
    None
}

/// Windows gives "UTC = local time + bias", in minutes, with one more bias for
/// standard time or daylight time, whichever `state` says is on.
#[cfg(any(windows, test))]
fn offset_from(state: u32, bias: i32, standard_bias: i32, daylight_bias: i32) -> Option<i32> {
    const STANDARD: u32 = 1;
    const DAYLIGHT: u32 = 2;
    const INVALID: u32 = u32::MAX;
    let extra = match state {
        // The call failed, and what is in the fields means nothing.
        INVALID => return None,
        STANDARD => standard_bias,
        DAYLIGHT => daylight_bias,
        // A zone without daylight time.
        _ => 0,
    };
    Some(bias.saturating_add(extra).saturating_neg())
}

#[cfg(test)]
mod tests {
    use super::{offset_from, Clock, SystemClock};

    #[test]
    fn the_offset_is_the_bias_turned_around() {
        // UTC-8 in winter and UTC-7 in summer, the way Windows reports them.
        assert_eq!(offset_from(1, 480, 0, -60), Some(-480));
        assert_eq!(offset_from(2, 480, 0, -60), Some(-420));
        // UTC+5:30, no daylight time.
        assert_eq!(offset_from(0, -330, 0, 0), Some(330));
        assert_eq!(offset_from(0, 0, 0, -60), Some(0));
        // The call failed: say nothing, not UTC and not whatever was in the fields.
        assert_eq!(offset_from(u32::MAX, 480, 0, -60), None);
        assert_eq!(offset_from(1, i32::MIN, -1, 0), Some(i32::MAX));
    }

    #[test]
    fn the_system_clock_gives_a_time_and_a_real_offset() {
        // 2026-01-01, well after anything this runs on was built.
        assert!(SystemClock.now_ms() > 1_767_225_600_000);
        // No zone is further than 14 hours from UTC, and only Windows is asked.
        match SystemClock.utc_offset_min() {
            Some(offset) => assert!((-14 * 60..=14 * 60).contains(&offset)),
            None if cfg!(windows) => panic!("Windows did not give its zone"),
            None => {}
        }
    }
}
