//! One narrow way to ask "what time is it", so the Pomodoro can be tested
//! without waiting for anything. See [`crate::pomodoro`].

use std::io;
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::note;

/// Milliseconds, from two different starting points. Both are whole numbers:
/// the timer counts, it does not measure fractions of a second.
pub trait Clock: std::fmt::Debug + Send + Sync {
    /// Milliseconds since this clock started. Only ever goes forwards.
    fn now_ms(&self) -> u64;

    /// Milliseconds since the Unix epoch, for the `ts` of a frame. A test clock
    /// makes these up; they are a stamp for the other side, not a measurement.
    fn unix_ms(&self) -> u64;
}

/// A clock that takes the PC's time from a trusted agent.
pub trait SetClock: Clock {
    /// It is `unix_ms` now, and local time is `utc_offset_min` minutes ahead of
    /// UTC. Without an offset, the one from before stays.
    fn set(&self, unix_ms: u64, utc_offset_min: Option<i32>);
}

/// The real clock: a `std::time::Instant` for counting and the system time for
/// `ts`. When it is set, the difference is kept here and added to every
/// [`Clock::unix_ms`]. One made with [`SystemClock::that_sets_the_system`] sets
/// the system's clock instead, if this process may do that. Counting is not touched by either.
#[derive(Debug)]
pub struct SystemClock {
    start: std::time::Instant,
    /// Sets the system's clock. `None` leaves it alone.
    set_system: Option<fn(u64) -> io::Result<()>>,
    /// What to add to the system's time.
    ahead_ms: AtomicI64,
    utc_offset_min: Mutex<Option<i32>>,
    /// Whether the log has said that the system's clock cannot be set.
    said: AtomicBool,
}

impl SystemClock {
    /// A clock that leaves the system's alone. Counting starts here.
    pub fn new() -> Self {
        Self::with_setter(None)
    }

    /// A clock that sets the system's too, which the config has to ask for.
    pub fn that_sets_the_system() -> Self {
        Self::with_setter(Some(set_system_clock))
    }

    fn with_setter(set_system: Option<fn(u64) -> io::Result<()>>) -> Self {
        Self {
            start: std::time::Instant::now(),
            set_system,
            ahead_ms: AtomicI64::new(0),
            utc_offset_min: Mutex::new(None),
            said: AtomicBool::new(false),
        }
    }

    /// Minutes local time is ahead of UTC, as the last agent that knew it said.
    pub fn utc_offset_min(&self) -> Option<i32> {
        *lock(&self.utc_offset_min)
    }
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The system's own time, in Unix milliseconds.
fn system_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|since| u64::try_from(since.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or_default()
}

/// Set the system's clock. Linux allows it to root and to a process with
/// `CAP_SYS_TIME`.
#[cfg(target_os = "linux")]
fn set_system_clock(unix_ms: u64) -> io::Result<()> {
    // SAFETY: `timespec` is plain numbers, for which all zeroes is a value.
    let mut time: libc::timespec = unsafe { std::mem::zeroed() };
    time.tv_sec = (unix_ms / 1_000) as _;
    time.tv_nsec = ((unix_ms % 1_000) * 1_000_000) as _;
    // SAFETY: `time` is a whole timespec that lives until the call returns.
    match unsafe { libc::clock_settime(libc::CLOCK_REALTIME, &time) } {
        0 => Ok(()),
        _ => Err(io::Error::last_os_error()),
    }
}

/// The device runs Linux. The core does not know how to do it anywhere else.
#[cfg(not(target_os = "linux"))]
fn set_system_clock(_unix_ms: u64) -> io::Result<()> {
    Err(io::Error::from(io::ErrorKind::Unsupported))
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
        system_ms().saturating_add_signed(self.ahead_ms.load(Ordering::Relaxed))
    }
}

impl SetClock for SystemClock {
    fn set(&self, unix_ms: u64, utc_offset_min: Option<i32>) {
        if utc_offset_min.is_some() {
            *lock(&self.utc_offset_min) = utc_offset_min;
        }
        let set = self.set_system.map(|set_system| set_system(unix_ms));
        let ahead = match set {
            Some(Ok(())) => 0,
            other => {
                let refused = other.and_then(Result::err);
                if let Some(error) = refused.filter(|_| !self.said.swap(true, Ordering::Relaxed)) {
                    note!("cannot set the system clock ({error}): the core keeps the PC's time for itself");
                }
                let signed = |ms: u64| i64::try_from(ms).unwrap_or(i64::MAX);
                signed(unix_ms).saturating_sub(signed(system_ms()))
            }
        };
        self.ahead_ms.store(ahead, Ordering::Relaxed);
    }
}

/// A clock a test drives by hand. Cloning it gives another handle to the same
/// reading, so the test can move the time a server task is counting on.
///
/// It is public because the tests in `tests/` are separate programs and need it;
/// nothing in the device build constructs one.
#[derive(Debug, Clone)]
pub struct FakeClock {
    now: Arc<AtomicU64>,
    /// The Unix time at zero, and the offset from UTC.
    unix: Arc<Mutex<(u64, Option<i32>)>>,
}

impl Default for FakeClock {
    fn default() -> Self {
        Self {
            now: Arc::default(),
            unix: Arc::new(Mutex::new((FAKE_UNIX_START, None))),
        }
    }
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

    /// The offset from UTC it was last set to.
    pub fn utc_offset_min(&self) -> Option<i32> {
        lock(&self.unix).1
    }
}

impl SetClock for FakeClock {
    fn set(&self, unix_ms: u64, utc_offset_min: Option<i32>) {
        let mut unix = lock(&self.unix);
        unix.0 = unix_ms.saturating_sub(self.now.load(Ordering::Relaxed));
        unix.1 = utc_offset_min.or(unix.1);
    }
}

impl Clock for FakeClock {
    fn now_ms(&self) -> u64 {
        self.now.load(Ordering::Relaxed)
    }

    fn unix_ms(&self) -> u64 {
        lock(&self.unix).0 + self.now.load(Ordering::Relaxed)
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

    // These two never touch the real clock of the machine they run on.

    #[test]
    fn a_clock_that_may_not_set_the_system_keeps_the_difference() {
        let clock = SystemClock::with_setter(Some(|_| {
            Err(io::Error::from(io::ErrorKind::PermissionDenied))
        }));
        for unix_ms in [FAKE_UNIX_START, 4_000_000_000_000] {
            let counted = clock.now_ms();
            clock.set(unix_ms, Some(-480));
            let now = clock.unix_ms();
            assert!((unix_ms..unix_ms + 5_000).contains(&now), "{now}");
            assert!(clock.now_ms() - counted < 5_000, "counting is not moved");
        }
        assert_eq!(clock.utc_offset_min(), Some(-480));
        clock.set(FAKE_UNIX_START, None);
        assert_eq!(clock.utc_offset_min(), Some(-480), "kept without a new one");
        // Nothing a peer can send makes it overflow.
        clock.set(u64::MAX, Some(i32::MIN));
        assert!(clock.unix_ms() >= i64::MAX as u64 - 5_000);
    }

    #[test]
    fn the_system_is_left_alone_unless_asked_for() {
        let clock = SystemClock::new();
        assert!(clock.set_system.is_none());
        assert!(SystemClock::that_sets_the_system().set_system.is_some());
        clock.set(4_000_000_000_000, None);
        assert!(clock.unix_ms() >= 4_000_000_000_000, "its own time follows");
        assert!(system_ms() < 4_000_000_000_000, "the system's does not");
    }

    #[test]
    fn a_clock_that_set_the_system_adds_nothing_to_it() {
        let clock = SystemClock::with_setter(Some(|_| Ok(())));
        clock.ahead_ms.store(1_000_000, Ordering::Relaxed);
        clock.set(FAKE_UNIX_START, None);
        assert_eq!(clock.ahead_ms.load(Ordering::Relaxed), 0);
    }
}
