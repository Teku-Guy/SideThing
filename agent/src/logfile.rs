//! The agent's log: one file with a size limit, and the one before it as `.old`.
//!
//! Each line opens the file, checks its real size and closes it again. A second
//! copy of the agent can then share the log without writing into a file the
//! first one moved aside. Two copies that rotate at the same moment can still
//! lose one file of history.

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct LogFile {
    path: PathBuf,
    max_bytes: u64,
    /// Keeps this program's own threads from rotating at the same time.
    turn: Mutex<()>,
}

impl LogFile {
    /// Nothing is opened until the first line, so this cannot fail.
    pub fn new(path: impl Into<PathBuf>, max_bytes: u64) -> LogFile {
        LogFile {
            path: path.into(),
            max_bytes,
            turn: Mutex::new(()),
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Add one line, with the UTC time in front and a newline at the end. A
    /// line that would pass the limit goes into a new file, whole. An error
    /// costs this line only: the next one starts from scratch.
    pub fn write(&self, text: &str) -> io::Result<()> {
        let line = format!("{} {}\n", utc_text(now_seconds()), text.trim_end());
        let _turn = self
            .turn
            .lock()
            .unwrap_or_else(|broken| broken.into_inner());

        if let Some(folder) = self.path.parent() {
            fs::create_dir_all(folder)?;
        }
        let size = fs::metadata(&self.path).map_or(0, |file| file.len());
        if size > 0 && size + line.len() as u64 > self.max_bytes {
            fs::rename(&self.path, old_path(&self.path))?;
        }
        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.path)?;
        file.write_all(line.as_bytes())
    }
}

/// Where the log moves to when it is full.
fn old_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(".old");
    PathBuf::from(name)
}

fn now_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

/// Seconds since 1970 as UTC text, such as "2026-12-20T03:44:00Z". The date is
/// Howard Hinnant's `civil_from_days`: years start in March, so a leap day is
/// always the last day, and 400 years (146,097 days) repeat exactly.
fn utc_text(seconds: u64) -> String {
    let days = seconds / 86_400 + 719_468; // since 0000-03-01
    let (era, day_of_era) = (days / 146_097, days % 146_097);
    let leap_days = day_of_era / 1_460 - day_of_era / 36_524 + day_of_era / 146_096;
    let year_of_era = (day_of_era - leap_days) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let from_march = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * from_march + 2) / 5 + 1;
    let month = (from_march + 2) % 12 + 1;
    let year = era * 400 + year_of_era + u64::from(month <= 2);
    let (hour, minute, second) = (seconds / 3_600 % 24, seconds / 60 % 60, seconds % 60);
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

#[cfg(test)]
mod tests {
    use super::{now_seconds, utc_text, LogFile};
    use crate::testutil::TempDir;
    use std::fs;
    use std::path::Path;

    /// The length of "2026-12-20T03:44:00Z " and of the newline.
    const EXTRA: u64 = 22;

    /// The lines in a file without their times, checking that each has one.
    fn lines(path: &Path) -> Vec<String> {
        let text = fs::read_to_string(path).unwrap_or_default();
        assert!(text.is_empty() || text.ends_with('\n'), "{text:?}");
        let without_time = |line: &str| {
            let (time, rest) = line.split_once(' ').expect("a line has a time");
            assert_eq!((time.len(), &time[19..]), (20, "Z"), "{line:?}");
            rest.to_string()
        };
        text.lines().map(without_time).collect()
    }

    fn log_in(dir: &TempDir, max_bytes: u64) -> LogFile {
        LogFile::new(dir.join("agent.log"), max_bytes)
    }

    #[test]
    fn utc_text_is_right_where_the_leap_rules_change() {
        for (seconds, text) in [
            (0, "1970-01-01T00:00:00Z"),
            (951_868_799, "2000-02-29T23:59:59Z"),
            (1_709_210_096, "2024-02-29T12:34:56Z"),
            (1_767_225_599, "2025-12-31T23:59:59Z"),
            (4_107_542_399, "2100-02-28T23:59:59Z"),
            (4_107_542_400, "2100-03-01T00:00:00Z"),
        ] {
            assert_eq!(utc_text(seconds), text);
        }
    }

    #[test]
    fn a_line_starts_with_the_current_time() {
        let dir = TempDir::new("log-time");
        let log = log_in(&dir, 4096);
        let before = now_seconds();
        log.write("first").unwrap();
        let text = fs::read_to_string(log.path()).unwrap();
        let near = (before..=now_seconds()).any(|second| text.starts_with(&utc_text(second)));
        assert!(near, "{text:?} does not start with the time");
    }

    #[test]
    fn makes_its_folder_and_adds_to_an_earlier_log() {
        let dir = TempDir::new("log-folder");
        let path = dir.join("new").join("agent.log");
        LogFile::new(&path, 4096).write("first").unwrap();
        // A newline from the caller does not leave an empty line.
        LogFile::new(&path, 4096).write("second\n").unwrap();
        assert_eq!(lines(&path), ["first", "second"]);
    }

    #[test]
    fn a_full_log_moves_aside_and_only_one_old_one_is_kept() {
        let dir = TempDir::new("log-limit");
        // Two lines of five letters fill it exactly, time and newline included.
        let log = log_in(&dir, 2 * (5 + EXTRA));
        let old = dir.join("agent.log.old");

        log.write("aaaaa").unwrap();
        log.write("bbbbb").unwrap();
        assert!(!old.exists(), "a log at its limit is not past it");

        log.write("ccccc").unwrap();
        assert_eq!(lines(&old), ["aaaaa", "bbbbb"]);
        assert_eq!(lines(log.path()), ["ccccc"]);

        log.write("ddddd").unwrap();
        log.write("eeeee").unwrap();
        assert_eq!(lines(&old), ["ccccc", "ddddd"]);
        assert_eq!(lines(log.path()), ["eeeee"]);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    }

    #[test]
    fn a_line_longer_than_the_limit_is_kept_whole() {
        let dir = TempDir::new("log-long");
        let log = log_in(&dir, 10);
        let old = dir.join("agent.log.old");
        log.write("longer than the whole limit").unwrap();
        assert!(!old.exists(), "there was nothing to move aside");
        log.write("next").unwrap();
        assert_eq!(lines(&old), ["longer than the whole limit"]);
        assert_eq!(lines(log.path()), ["next"]);
    }

    /// The installed agent and one started by hand write to the same file.
    #[test]
    fn two_copies_share_the_log_without_losing_recent_lines() {
        let dir = TempDir::new("log-shared");
        let limit = 4 * (2 + EXTRA);
        let copies = [log_in(&dir, limit), log_in(&dir, limit)];
        for number in 10..24 {
            copies[number % 2].write(&number.to_string()).unwrap();
        }
        let mut kept = lines(&dir.join("agent.log.old"));
        kept.extend(lines(copies[0].path()));
        // 14 lines, 4 to a file: the last full file and the 2 lines after it.
        assert_eq!(kept, ["18", "19", "20", "21", "22", "23"]);
    }

    #[test]
    fn a_blocked_move_costs_only_the_lines_written_meanwhile() {
        let dir = TempDir::new("log-blocked");
        let log = log_in(&dir, 10);
        log.write("kept").unwrap();

        // A folder with something in it cannot be replaced by a file.
        let old = dir.join("agent.log.old");
        fs::create_dir(&old).unwrap();
        fs::write(old.join("busy"), "").unwrap();
        assert!(log.write("lost").is_err());
        assert_eq!(lines(log.path()), ["kept"]);

        fs::remove_dir_all(&old).unwrap();
        log.write("after").unwrap();
        assert_eq!(lines(&old), ["kept"]);
        assert_eq!(lines(log.path()), ["after"]);
    }
}
