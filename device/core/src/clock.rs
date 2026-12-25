//! One narrow way to ask "what time is it", so the Pomodoro can be tested
//! without waiting for anything. See [`crate::pomodoro`].
//!
//! The clock also knows how well it knows the time of day: not at all, roughly
//! (the time saved before the device was last switched off) or surely (a PC
//! said so). PROTOCOL.md, "Time".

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

    /// The time of day, or `None` while this clock was never told it. A clock
    /// that cannot be told never knows.
    fn time_of_day(&self) -> Option<TimeOfDay> {
        None
    }
}

/// What a clock that was told the time says it is now.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TimeOfDay {
    /// Milliseconds since the Unix epoch.
    pub unix_ms: u64,
    /// Minutes local time is ahead of UTC. `None` while nobody said.
    pub utc_offset_min: Option<i32>,
    /// Whether this is only the saved time counted on, which is behind by
    /// however long the device was off.
    pub rough: bool,
}

/// A clock that takes the PC's time from a trusted agent.
pub trait SetClock: Clock {
    /// It is `unix_ms` now, and local time is `utc_offset_min` minutes ahead of
    /// UTC. Without an offset, the one from before stays. From here on the
    /// time is sure.
    fn set(&self, unix_ms: u64, utc_offset_min: Option<i32>);

    /// Count on from a time that was saved before the device went off. The
    /// time is rough after this. It changes nothing once the clock was told
    /// the time in either way, and it never sets the system's clock.
    fn restore(&self, unix_ms: u64, utc_offset_min: Option<i32>);
}

/// How well a clock knows the time of day.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
enum Known {
    /// Never told.
    #[default]
    No,
    /// Restored from the disk.
    Roughly,
    /// Set by an agent.
    Surely,
}

/// What a clock was told, apart from the time itself.
#[derive(Debug, Clone, Copy, Default)]
struct Told {
    known: Known,
    utc_offset_min: Option<i32>,
}

impl Told {
    fn time_of_day(self, unix_ms: u64) -> Option<TimeOfDay> {
        (self.known != Known::No).then_some(TimeOfDay {
            unix_ms,
            utc_offset_min: self.utc_offset_min,
            rough: self.known == Known::Roughly,
        })
    }
}

/// The real clock: a `std::time::Instant` for counting and the system time for
/// `ts`. When it is set, the difference is kept here and added to every
/// [`Clock::unix_ms`]. One made with [`SystemClock::that_sets_the_system`] sets
/// the system's clock instead, if this process may do that. A restored time is
/// always kept as a difference. Counting is not touched by any of this.
#[derive(Debug)]
pub struct SystemClock {
    start: std::time::Instant,
    /// Sets the system's clock. `None` leaves it alone.
    set_system: Option<fn(u64) -> io::Result<()>>,
    /// What to add to the system's time.
    ahead_ms: AtomicI64,
    /// Held while `ahead_ms` is changed, so a set and a restore do not mix.
    told: Mutex<Told>,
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
            told: Mutex::new(Told::default()),
            said: AtomicBool::new(false),
        }
    }

    /// Minutes local time is ahead of UTC, as the last agent that knew it said.
    pub fn utc_offset_min(&self) -> Option<i32> {
        lock(&self.told).utc_offset_min
    }

    /// How far `unix_ms` is ahead of the system's time.
    fn ahead_of_system(unix_ms: u64) -> i64 {
        let signed = |ms: u64| i64::try_from(ms).unwrap_or(i64::MAX);
        signed(unix_ms).saturating_sub(signed(system_ms()))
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

    fn time_of_day(&self) -> Option<TimeOfDay> {
        let told = *lock(&self.told);
        told.time_of_day(self.unix_ms())
    }
}

impl SetClock for SystemClock {
    fn set(&self, unix_ms: u64, utc_offset_min: Option<i32>) {
        let mut told = lock(&self.told);
        told.known = Known::Surely;
        told.utc_offset_min = utc_offset_min.or(told.utc_offset_min);
        let set = self.set_system.map(|set_system| set_system(unix_ms));
        let ahead = match set {
            Some(Ok(())) => 0,
            other => {
                let refused = other.and_then(Result::err);
                if let Some(error) = refused.filter(|_| !self.said.swap(true, Ordering::Relaxed)) {
                    note!("cannot set the system clock ({error}): the core keeps the PC's time for itself");
                }
                Self::ahead_of_system(unix_ms)
            }
        };
        self.ahead_ms.store(ahead, Ordering::Relaxed);
    }

    fn restore(&self, unix_ms: u64, utc_offset_min: Option<i32>) {
        let mut told = lock(&self.told);
        if told.known != Known::No {
            return;
        }
        *told = Told {
            known: Known::Roughly,
            utc_offset_min,
        };
        // Counted on with the system's clock, which runs while the core does
        // (guess: nothing else on the device moves it without a PC).
        let ahead = Self::ahead_of_system(unix_ms);
        self.ahead_ms.store(ahead, Ordering::Relaxed);
    }
}

/// A clock a test drives by hand. Cloning it gives another handle to the same
/// reading, so the test can move the time a server task is counting on.
///
/// It is public because the tests in `tests/` are separate programs and need it;
/// nothing in the device build constructs one. Like the real one it does not
/// know the time of day until it is set or restored; its `ts` is made up.
#[derive(Debug, Clone)]
pub struct FakeClock {
    now: Arc<AtomicU64>,
    /// The Unix time at zero, and what it was told.
    unix: Arc<Mutex<(u64, Told)>>,
}

impl Default for FakeClock {
    fn default() -> Self {
        Self {
            now: Arc::default(),
            unix: Arc::new(Mutex::new((FAKE_UNIX_START, Told::default()))),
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

    /// The offset from UTC it was last told.
    pub fn utc_offset_min(&self) -> Option<i32> {
        lock(&self.unix).1.utc_offset_min
    }
}

impl SetClock for FakeClock {
    fn set(&self, unix_ms: u64, utc_offset_min: Option<i32>) {
        let mut unix = lock(&self.unix);
        unix.0 = unix_ms.saturating_sub(self.now.load(Ordering::Relaxed));
        unix.1.known = Known::Surely;
        unix.1.utc_offset_min = utc_offset_min.or(unix.1.utc_offset_min);
    }

    fn restore(&self, unix_ms: u64, utc_offset_min: Option<i32>) {
        let mut unix = lock(&self.unix);
        if unix.1.known != Known::No {
            return;
        }
        unix.0 = unix_ms.saturating_sub(self.now.load(Ordering::Relaxed));
        unix.1 = Told {
            known: Known::Roughly,
            utc_offset_min,
        };
    }
}

impl Clock for FakeClock {
    fn now_ms(&self) -> u64 {
        self.now.load(Ordering::Relaxed)
    }

    fn unix_ms(&self) -> u64 {
        let start = lock(&self.unix).0;
        start.saturating_add(self.now.load(Ordering::Relaxed))
    }

    fn time_of_day(&self) -> Option<TimeOfDay> {
        let (start, told) = *lock(&self.unix);
        told.time_of_day(start.saturating_add(self.now.load(Ordering::Relaxed)))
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
    fn a_clock_knows_nothing_then_roughly_then_surely_and_never_less() {
        let fake = FakeClock::new();
        let real = SystemClock::new();
        let clocks: [&dyn SetClock; 2] = [&fake, &real];
        for clock in clocks {
            assert_eq!(clock.time_of_day(), None, "never told");
            clock.restore(FAKE_UNIX_START, Some(60));
            let rough = clock.time_of_day().expect("restored");
            assert!(rough.rough);
            assert_eq!(rough.utc_offset_min, Some(60));
            assert!((FAKE_UNIX_START..FAKE_UNIX_START + 5_000).contains(&rough.unix_ms));
            assert!(clock.unix_ms() < FAKE_UNIX_START + 5_000, "ts follows");
            // A second saved time does not replace the first.
            clock.restore(5, None);
            assert_eq!(clock.time_of_day().map(|now| now.rough), Some(true));
            assert!(clock.unix_ms() >= FAKE_UNIX_START);

            clock.set(4_000_000_000_000, None);
            let sure = clock.time_of_day().expect("set");
            assert!(!sure.rough);
            assert_eq!(sure.utc_offset_min, Some(60), "kept without a new one");
            assert!(sure.unix_ms >= 4_000_000_000_000);
            // And a saved time never replaces what an agent said.
            clock.restore(FAKE_UNIX_START, Some(-480));
            let still = clock.time_of_day().expect("set");
            assert!(!still.rough);
            assert_eq!(still.utc_offset_min, Some(60));
            assert!(still.unix_ms >= 4_000_000_000_000);
        }
        fake.advance(1_500);
        let later = fake.time_of_day().expect("set");
        assert_eq!(later.unix_ms, 4_000_000_000_000 + 1_500, "it counts on");
    }

    #[test]
    fn a_restored_time_never_sets_the_system_and_cannot_overflow() {
        let clock = SystemClock::with_setter(Some(|_| panic!("the system's clock was set")));
        clock.restore(FAKE_UNIX_START, None);
        let rough = clock.time_of_day().expect("restored");
        assert!(rough.rough && rough.utc_offset_min.is_none());
        assert!(
            system_ms() > FAKE_UNIX_START + 5_000,
            "the system's is not moved"
        );
        for unix_ms in [0, u64::MAX] {
            let clock = SystemClock::new();
            clock.restore(unix_ms, Some(i32::MIN));
            let now = clock.time_of_day().expect("restored").unix_ms;
            assert!(now < 5_000 || now >= i64::MAX as u64 - 5_000, "{now}");
        }
        let fake = FakeClock::new();
        fake.advance(10);
        fake.restore(u64::MAX, None);
        fake.advance(10);
        assert_eq!(fake.unix_ms(), u64::MAX);
    }

    #[test]
    fn a_clock_that_set_the_system_adds_nothing_to_it() {
        let clock = SystemClock::with_setter(Some(|_| Ok(())));
        clock.ahead_ms.store(1_000_000, Ordering::Relaxed);
        clock.set(FAKE_UNIX_START, None);
        assert_eq!(clock.ahead_ms.load(Ordering::Relaxed), 0);
    }
}
