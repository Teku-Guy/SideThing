//! The file that holds the last time a PC told the core, next to the config,
//! so a device with no clock of its own has a rough time after a restart. The
//! rules are in PROTOCOL.md, "Time".
//!
//! [`read`] and [`write`] block on the disk. [`keep_saved`] runs the writes
//! off the runtime's thread, one at a time.

use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use tokio::task::spawn_blocking;
use tokio::time::{timeout_at, Instant};

use crate::clock::Clock;
use crate::hub::Hub;
use crate::note;
use crate::tokens::{Disk, TokenFile};

/// How often the time is written while it is sure.
const SAVE_EVERY: Duration = Duration::from_secs(5 * 60);

/// A set that moves the clock by less than this gets no write of its own: an
/// agent sets the clock once a minute, and the flash is not written that often
/// for nothing (guess: how much wear that would be was not measured).
const WORTH_A_WRITE_MS: u64 = 2_000;

/// What the file holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SavedTime {
    /// Milliseconds since the Unix epoch, when it was written.
    pub unix_ms: u64,
    /// Minutes local time was ahead of UTC then, if an agent had said.
    #[serde(default)]
    pub utc_offset_min: Option<i32>,
}

/// The time file itself. Written like the token file: whole or not at all.
#[derive(Debug)]
pub struct TimeFile(TokenFile);

impl TimeFile {
    /// The file that belongs to `config`: its name with `.time` added.
    pub fn next_to(config: &Path) -> Self {
        Self(TokenFile::beside(config, ".time"))
    }
}

impl Disk for TimeFile {
    fn read(&self) -> std::io::Result<Option<String>> {
        self.0.read()
    }

    fn write(&self, text: &str) -> std::io::Result<()> {
        self.0.write(text)
    }
}

/// The saved time. `None` when there is no file, which is normal: the core
/// has not been told the time yet, or the file was removed.
pub fn read(disk: &dyn Disk) -> Result<Option<SavedTime>, String> {
    let text = disk.read();
    let text = text.map_err(|error| format!("cannot read the time file: {error}"))?;
    let Some(text) = text else {
        return Ok(None);
    };
    let saved = toml::from_str(&text);
    saved
        .map(Some)
        .map_err(|error| format!("the time file is damaged: {}", error.message()))
}

/// Replace what the file holds.
pub fn write(disk: &dyn Disk, time: SavedTime) -> Result<(), String> {
    let written = disk.write(&text_of(time));
    written.map_err(|error| format!("cannot write the time file: {error}"))
}

fn text_of(time: SavedTime) -> String {
    // The file's numbers are signed 64-bit. A time past that is not a time.
    let unix_ms = time.unix_ms.min(i64::MAX as u64);
    let mut text = format!(
        "# Written by the device core: the last time a PC told it. Safe to delete.\n\
         unix_ms = {unix_ms}\n"
    );
    if let Some(offset) = time.utc_offset_min {
        text.push_str(&format!("utc_offset_min = {offset}\n"));
    }
    text
}

/// Write the time when an agent sets the clock, and every 5 minutes after
/// that. Never returns. Nothing is written while the time is not sure, so a
/// rough time never goes back to the disk.
///
/// A set that agrees with what the file holds, counted on, waits for the
/// 5 minutes instead. A write that fails is logged once and tried again at
/// the next set or 5 minutes later. One write is under way at a time: a disk
/// that hangs is waited for, here and not on the runtime's thread.
pub async fn keep_saved(disk: impl Disk, clock: Arc<dyn Clock>, hub: Arc<Hub>) {
    let disk: Arc<dyn Disk> = Arc::new(disk);
    // What the file holds, and the clock's count when that was written.
    let mut file: Option<(SavedTime, u64)> = None;
    // When to write whether or not the clock is set again.
    let mut due: Option<Instant> = None;
    // The last failure the log has.
    let mut said = String::new();
    loop {
        let was_set = match due {
            Some(due) => timeout_at(due, hub.clock_set()).await.is_ok(),
            None => {
                hub.clock_set().await;
                true
            }
        };
        let Some(now) = clock.time_of_day().filter(|now| !now.rough) else {
            continue;
        };
        let time = SavedTime {
            unix_ms: now.unix_ms,
            utc_offset_min: now.utc_offset_min,
        };
        let counted = clock.now_ms();
        let agrees = file.is_some_and(|(saved, at)| {
            let expected = saved.unix_ms.saturating_add(counted.saturating_sub(at));
            saved.utc_offset_min == time.utc_offset_min
                && expected.abs_diff(time.unix_ms) < WORTH_A_WRITE_MS
        });
        if was_set && agrees {
            continue;
        }
        due = Some(Instant::now() + SAVE_EVERY);
        let to = Arc::clone(&disk);
        let written = spawn_blocking(move || write(to.as_ref(), time)).await;
        let written = written.unwrap_or_else(|_| Err("the time file's write did not run".into()));
        match written {
            Ok(()) => {
                file = Some((time, counted));
                said.clear();
            }
            Err(problem) => {
                file = None;
                if problem != said {
                    note!("{problem}: the time is not saved");
                    said = problem;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::io;
    use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
    use std::sync::Mutex;

    use tokio::time::sleep;

    use super::*;
    use crate::clock::{FakeClock, SetClock as _};
    use crate::pomodoro::{Block, BlockPhase, Pomodoro};

    const NOW_MS: u64 = 1_800_000_000_000;
    const MINUTE_MS: u64 = 60_000;

    #[test]
    fn what_is_written_is_read_back_by_the_next_start() {
        let name = format!("sidething-core-time-{}", std::process::id());
        let folder = std::env::temp_dir().join(name);
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).expect("the folder");
        let config = folder.join("local.toml");
        let file = TimeFile::next_to(&config);
        assert_eq!(read(&file), Ok(None), "no file is normal");
        for utc_offset_min in [Some(-480), Some(0), None] {
            let time = SavedTime {
                unix_ms: NOW_MS,
                utc_offset_min,
            };
            write(&file, time).expect("written");
            assert_eq!(read(&TimeFile::next_to(&config)), Ok(Some(time)));
        }
        let names: Vec<_> = fs::read_dir(&folder)
            .expect("the folder")
            .map(|entry| entry.expect("an entry").file_name())
            .collect();
        assert_eq!(names, ["local.toml.time"], "and no half-written file");
        // A folder that is not there fails, and says so.
        let nowhere = TimeFile::next_to(&folder.join("missing").join("local.toml"));
        let time = SavedTime {
            unix_ms: NOW_MS,
            utc_offset_min: None,
        };
        assert!(write(&nowhere, time).is_err());
        let _ = fs::remove_dir_all(folder);
    }

    /// The time file as text, with a switch for a disk that fails.
    #[derive(Clone, Default)]
    struct FakeDisk(Arc<DiskState>);

    #[derive(Default)]
    struct DiskState {
        text: Mutex<Option<String>>,
        fails: AtomicBool,
        writes: AtomicU32,
    }

    impl FakeDisk {
        fn holding(text: &str) -> FakeDisk {
            let disk = FakeDisk::default();
            *disk.0.text.lock().unwrap() = Some(text.to_owned());
            disk
        }

        fn saved(&self) -> Option<SavedTime> {
            read(self).expect("a file the core wrote")
        }

        fn writes(&self) -> u32 {
            self.0.writes.load(Ordering::SeqCst)
        }

        /// Wait for one more write than `before`, or a try that failed.
        async fn written_after(&self, before: u32) {
            for _ in 0..1_000 {
                if self.writes() > before {
                    return;
                }
                sleep(Duration::from_millis(1)).await;
            }
            panic!("nothing was written");
        }
    }

    impl Disk for FakeDisk {
        fn read(&self) -> io::Result<Option<String>> {
            Ok(self.0.text.lock().unwrap().clone())
        }

        fn write(&self, text: &str) -> io::Result<()> {
            self.0.writes.fetch_add(1, Ordering::SeqCst);
            if self.0.fails.load(Ordering::SeqCst) {
                return Err(io::Error::other("the disk is full"));
            }
            *self.0.text.lock().unwrap() = Some(text.to_owned());
            Ok(())
        }
    }

    #[test]
    fn a_damaged_file_is_an_error_and_an_odd_time_is_not() {
        for text in [
            "",
            "unix_ms = ",
            "unix_ms = \"soon\"\n",
            "unix_ms = -5\n",
            "unix_ms = 99999999999999999999999\n",
            "utc_offset_min = 60\n",
            "unix_ms = 5\nutc_offset_min = 99999999999\n",
            "unix_ms = 5\nsomething = 1\n",
            "\u{0}\u{0}\u{0}\u{0}",
        ] {
            let problem = read(&FakeDisk::holding(text)).expect_err("damaged");
            assert!(problem.contains("damaged"), "{problem}");
        }
        // Too early or too late to be true is still a file that can be read.
        for unix_ms in [0, u64::MAX] {
            let disk = FakeDisk::default();
            let time = SavedTime {
                unix_ms,
                utc_offset_min: Some(i32::MIN),
            };
            write(&disk, time).expect("written");
            let back = disk.saved().expect("a time");
            assert_eq!(back.unix_ms, unix_ms.min(i64::MAX as u64));
            assert_eq!(back.utc_offset_min, Some(i32::MIN));
        }
    }

    /// A hub and its clock, with the time being saved to a fake disk.
    fn saving(disk: &FakeDisk) -> (Arc<Hub>, FakeClock) {
        let clock = FakeClock::new();
        let block = Block {
            phase: BlockPhase::Work,
            minutes: 50,
        };
        let timer = Pomodoro::new(vec![block], &clock).unwrap();
        let hub = Hub::with_clock(timer, Arc::new(clock.clone()));
        let keeper = keep_saved(disk.clone(), Arc::new(clock.clone()), Arc::clone(&hub));
        tokio::spawn(keeper);
        (hub, clock)
    }

    /// Both clocks move: the one the core counts on and the one it waits by.
    async fn pass(clock: &FakeClock, minutes: u64) {
        clock.advance(minutes * MINUTE_MS);
        sleep(Duration::from_millis(minutes * MINUTE_MS)).await;
    }

    #[tokio::test(start_paused = true)]
    async fn a_rough_time_is_never_written_and_a_sure_one_every_five_minutes() {
        let disk = FakeDisk::default();
        let (hub, clock) = saving(&disk);
        pass(&clock, 30).await;
        assert_eq!(disk.writes(), 0, "nothing while the time is unknown");
        clock.restore(NOW_MS, Some(60));
        // Not even when something says the clock was set.
        hub.clock_was_set();
        pass(&clock, 30).await;
        assert_eq!(disk.writes(), 0, "nothing while the time is rough");

        clock.set(NOW_MS, Some(-480));
        hub.clock_was_set();
        disk.written_after(0).await;
        let first = SavedTime {
            unix_ms: NOW_MS,
            utc_offset_min: Some(-480),
        };
        assert_eq!(disk.saved(), Some(first), "written when it is set");

        // Four minutes on nothing more is written. After five it is.
        pass(&clock, 4).await;
        assert_eq!(disk.writes(), 1);
        pass(&clock, 1).await;
        disk.written_after(1).await;
        let unix_ms = disk.saved().expect("a time").unix_ms;
        assert!((NOW_MS + 5 * MINUTE_MS..NOW_MS + 6 * MINUTE_MS).contains(&unix_ms));
        pass(&clock, 5).await;
        disk.written_after(2).await;
        assert!(disk.saved().expect("a time").unix_ms >= NOW_MS + 10 * MINUTE_MS);
    }

    #[tokio::test(start_paused = true)]
    async fn a_set_is_written_at_once_only_when_it_changes_something() {
        let disk = FakeDisk::default();
        let (hub, clock) = saving(&disk);
        clock.set(NOW_MS, None);
        hub.clock_was_set();
        disk.written_after(0).await;

        // The agent says the same a minute later: the file is as good as it was.
        pass(&clock, 1).await;
        clock.set(NOW_MS + MINUTE_MS + 40, None);
        hub.clock_was_set();
        sleep(Duration::from_secs(1)).await;
        assert_eq!(disk.writes(), 1);

        // The PC's clock was corrected by an hour.
        let corrected = NOW_MS + 61 * MINUTE_MS;
        clock.set(corrected, None);
        hub.clock_was_set();
        disk.written_after(1).await;
        assert_eq!(disk.saved().expect("a time").unix_ms, corrected);

        // The offset changed, as when daylight saving starts.
        clock.set(corrected, Some(60));
        hub.clock_was_set();
        disk.written_after(2).await;
        assert_eq!(disk.saved().expect("a time").utc_offset_min, Some(60));
    }

    #[tokio::test(start_paused = true)]
    async fn a_write_that_fails_stops_nothing_and_is_tried_again() {
        let disk = FakeDisk::default();
        disk.0.fails.store(true, Ordering::SeqCst);
        let (hub, clock) = saving(&disk);
        clock.set(NOW_MS, None);
        hub.clock_was_set();
        disk.written_after(0).await;
        assert_eq!(disk.saved(), None);
        // Five minutes later by itself, and at the next set.
        pass(&clock, 5).await;
        disk.written_after(1).await;
        clock.set(NOW_MS + 5 * MINUTE_MS, None);
        hub.clock_was_set();
        disk.written_after(2).await;
        assert_eq!(disk.saved(), None);

        disk.0.fails.store(false, Ordering::SeqCst);
        pass(&clock, 5).await;
        disk.written_after(3).await;
        let unix_ms = disk.saved().expect("a time").unix_ms;
        assert!(unix_ms >= NOW_MS + 10 * MINUTE_MS, "{unix_ms}");
    }
}
