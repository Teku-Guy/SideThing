//! One narrow way to ask "what time is it", so the Pomodoro can be tested
//! without waiting for anything. See [`crate::pomodoro`].

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

/// Milliseconds, from two different starting points. Both are whole numbers:
/// the timer counts, it does not measure fractions of a second.
pub trait Clock: std::fmt::Debug + Send + Sync {
    /// Milliseconds since this clock started. Only ever goes forwards.
    fn now_ms(&self) -> u64;

    /// Milliseconds since the Unix epoch, for the `ts` of a frame. A test clock
    /// makes these up; they are a stamp for the other side, not a measurement.
    fn unix_ms(&self) -> u64;
}

/// The real clock: a `std::time::Instant` for counting and the system time for
/// `ts`. It allocates nothing and keeps no state between calls.
#[derive(Debug, Clone)]
pub struct SystemClock {
    start: std::time::Instant,
}

impl SystemClock {
    /// The clock the device runs on. Counting starts here.
    pub fn new() -> Self {
        Self {
            start: std::time::Instant::now(),
        }
    }
}

impl Default for SystemClock {
    fn default() -> Self {
        Self::new()
    }
}

impl Clock for SystemClock {
    fn now_ms(&self) -> u64 {
        u64::try_from(self.start.elapsed().as_millis()).unwrap_or(u64::MAX)
    }

    fn unix_ms(&self) -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|since| u64::try_from(since.as_millis()).unwrap_or(u64::MAX))
            .unwrap_or_default()
    }
}

/// A clock a test drives by hand. Cloning it gives another handle to the same
/// reading, so the test can move the time a server task is counting on.
///
/// It is public because the tests in `tests/` are separate programs and need it;
/// nothing in the device build constructs one.
#[derive(Debug, Clone, Default)]
pub struct FakeClock {
    now: Arc<AtomicU64>,
}

/// What a fake `ts` starts at: the millisecond the fixtures use, so a test can
/// read a frame's timestamp and recognise it.
const FAKE_UNIX_START: u64 = 1_766_140_000_000;

impl FakeClock {
    /// A clock at zero milliseconds.
    pub fn new() -> Self {
        Self::default()
    }

    /// Move it forwards. Tests use this instead of sleeping.
    pub fn advance(&self, millis: u64) {
        self.now.fetch_add(millis, Ordering::Relaxed);
    }

    /// Where it stands, for assertions.
    pub fn now_ms(&self) -> u64 {
        self.now.load(Ordering::Relaxed)
    }
}

impl Clock for FakeClock {
    fn now_ms(&self) -> u64 {
        self.now.load(Ordering::Relaxed)
    }

    fn unix_ms(&self) -> u64 {
        FAKE_UNIX_START + self.now.load(Ordering::Relaxed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_fake_clock_only_moves_when_a_test_moves_it() {
        let clock = FakeClock::new();
        assert_eq!(clock.now_ms(), 0);
        clock.advance(1_000);
        let other = clock.clone();
        clock.advance(500);
        assert_eq!(other.now_ms(), 1_500, "a clone reads the same clock");
        assert_eq!(clock.unix_ms(), FAKE_UNIX_START + 1_500);
    }

    #[test]
    fn the_system_clock_counts_up_and_stamps_the_epoch() {
        let clock = SystemClock::new();
        let first = clock.now_ms();
        std::thread::sleep(std::time::Duration::from_millis(5));
        assert!(clock.now_ms() > first, "counting went forwards");
        assert!(clock.unix_ms() > FAKE_UNIX_START, "the epoch stamp is real");
    }
}
