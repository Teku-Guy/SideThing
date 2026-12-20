//! The agent's log, in a file that keeps to a size limit. The windowless agent
//! has nowhere else to leave its errors and runs for weeks between restarts, so
//! the log has to stay small by itself: a rotation moves the current file aside
//! and starts again, and only the log and the one before it are ever kept.
//!
//! Two files is the most this ever keeps, and a write is never split between
//! them, which is what makes a rotated log readable on its own. A rotation
//! Windows can refuse — a viewer or a virus scan holding one of the files for a
//! moment — costs the one write that needed it rather than the rest of the run.
//!
//! Every line leads with its UTC time, as in "2026-12-20T03:44:00Z first
//! check". The time goes on in `write` alone, the one place a line reaches the
//! file, so whatever logs later carries a time too without being told, and the
//! limit counts the time like any other byte of the line.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

/// The name of the file the log moves to when it is full. Only one is kept.
const OLD_SUFFIX: &str = ".old";

/// A log file that keeps to a size limit, with the one log before it behind it.
/// Shareable, so any thread holding it can write.
pub struct LogFile {
    path: PathBuf,
    max_bytes: u64,
    state: Mutex<Open>,
}

/// What the log holds at the moment: the file, if it is open, how much of it is
/// used, and whether it has been closed for good.
struct Open {
    file: Option<File>,
    size: u64,
    closed: bool,
}

impl LogFile {
    /// Start logging to `path`, making its folder when it is not there yet, and
    /// adding to what is already there rather than starting over.
    pub fn open(path: impl Into<PathBuf>, max_bytes: u64) -> io::Result<LogFile> {
        let path = path.into();
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let mut open = Open {
            file: None,
            size: 0,
            closed: false,
        };
        open_end(&path, &mut open)?;
        Ok(LogFile {
            path,
            max_bytes,
            state: Mutex::new(open),
        })
    }

    /// The path's size limit in bytes, so a caller can say what it opened.
    pub fn max_bytes(&self) -> u64 {
        self.max_bytes
    }

    /// Write one line: `text` led by the current UTC time and a space, moved
    /// into a new file first when the whole line would pass the limit. The
    /// answer is how many bytes went in, the time included, so a write the
    /// limit refused reports itself the same way any refused write does.
    pub fn write(&self, text: &[u8]) -> io::Result<usize> {
        // The time goes on here and nowhere else, and it counts against the
        // limit like any other byte of the line.
        let time = utc_text(now_seconds());
        let mut line = Vec::with_capacity(time.len() + 1 + text.len());
        line.extend_from_slice(time.as_bytes());
        line.push(b' ');
        line.extend_from_slice(text);

        let mut open = self.hold();
        if open.closed {
            return Err(io::Error::new(
                io::ErrorKind::BrokenPipe,
                "the log file is closed",
            ));
        }
        // A rotation that was refused left nothing open, so this is where the
        // log opens itself again and learns the size it really has.
        if open.file.is_none() {
            open_end(&self.path, &mut open)?;
        }
        // Only a write that would pass the limit moves the file aside, and never
        // an empty one: a line longer than the whole limit then goes into a new
        // file in one piece rather than rotating a log of nothing away.
        if open.size > 0 && open.size + line.len() as u64 > self.max_bytes {
            rotate(&self.path, &mut open)?;
        }
        let file = open.file.as_mut().expect("the log was opened just above");
        file.write_all(&line)?;
        open.size += line.len() as u64;
        Ok(line.len())
    }

    /// Close the log. Closing it again is not an error, and nothing after this
    /// opens it again.
    pub fn close(&self) -> io::Result<()> {
        let mut open = self.hold();
        // Letting go of the file is the closing; nothing here can fail.
        open.file = None;
        open.closed = true;
        Ok(())
    }

    /// The state, taking it back from a thread that panicked while holding it:
    /// the only thing in it is which file is open and how big it is, and a
    /// writer that panicked has left no half of anything behind.
    fn hold(&self) -> MutexGuard<'_, Open> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

impl Drop for LogFile {
    fn drop(&mut self) {
        // Close on the way out. A log left open would hold its folder on
        // Windows, which is where the tests keep theirs.
        let _ = self.close();
    }
}

/// Open the log at the end and take in its size, so the limit counts what the
/// file already held and not only what this run has written into it.
fn open_end(path: &Path, open: &mut Open) -> io::Result<()> {
    let file = OpenOptions::new().create(true).append(true).open(path)?;
    open.size = file.metadata()?.len();
    open.file = Some(file);
    Ok(())
}

/// Move the log aside and start again, so the log the agent began with is the
/// log that gets read back.
fn rotate(path: &Path, open: &mut Open) -> io::Result<()> {
    // Letting go of the file first is not tidiness: Windows will not move a file
    // that is still open, and this is where a refusal comes from.
    open.file = None;
    fs::rename(path, old_path(path))?;
    open_end(path, open)
}

/// Where the log moves to when it is full.
fn old_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_os_string();
    name.push(OLD_SUFFIX);
    PathBuf::from(name)
}

/// The clock in whole seconds since the epoch, which is what a line's time is
/// made from. A clock set before the epoch reads as the epoch: there is no
/// earlier time to say.
fn now_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

/// The whole seconds since 1970-01-01 as a UTC time, "2026-12-20T03:44:00Z".
/// The standard library keeps no calendar of its own, so this is Howard
/// Hinnant's days-from-civil arithmetic: days become year, month and day by
/// counting 400-year eras, and with them the calendar's own rules — every
/// fourth year, the centuries left out, the centuries divisible by 400 put
/// back. Nothing is measured, so the same seconds always give the same text.
fn utc_text(seconds: u64) -> String {
    let days = (seconds / 86_400) as i64;
    let within_day = seconds % 86_400;
    // Count from 0000-03-01 rather than from the year's start: from that day
    // every month runs whole through the shifted year.
    let shifted = days + 719_468;
    let era = shifted / 146_097; // whole 400-year eras; the epoch lands inside one
    let day_of_era = shifted - era * 146_097;
    // The day's place inside its era is [0, 146096]. To find the year inside
    // the era: 1460, 36524 and 146096 are the leap days an era's years carry,
    // every fourth minus the century years plus its 400th.
    let leap_days = day_of_era / 1460 - day_of_era / 36_524 + day_of_era / 146_096;
    let year_of_era = (day_of_era - leap_days) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_from_march = (5 * day_of_year + 2) / 153; // [0, 11] with March first
    let day = day_of_year - (153 * month_from_march + 2) / 5 + 1; // [1, 31]
    let month = if month_from_march < 10 {
        month_from_march + 3
    } else {
        month_from_march - 9
    }; // [1, 12]
    let year = year_of_era + era * 400 + i64::from(month <= 2); // January back a year
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        within_day / 3_600,
        within_day % 3_600 / 60,
        within_day % 60
    )
}

#[cfg(test)]
mod tests {
    use super::{utc_text, LogFile};
    use crate::testutil::TempDir;
    use std::fs;
    use std::io::ErrorKind;
    use std::path::Path;
    use std::time::{SystemTime, UNIX_EPOCH};

    // Tests write under a temporary folder and listen to nothing, so they run on
    // any computer. They also have to run on Windows, because only Windows
    // refuses to move a file that is still open.

    /// The log name every test shares.
    const LOG_NAME: &str = "agent.log";

    /// How `Write` answers once the log is closed. A rotation that was refused
    /// must not answer like this, because that would stop the log for good.
    const CLOSED: ErrorKind = ErrorKind::BrokenPipe;

    /// The time each line leads with: a UTC time and the space after it, as in
    /// "2026-12-20T03:44:00Z ".
    const TIME_FIELD: &str = "2026-12-20T03:44:00Z ";

    /// A log in the folder given. Nothing needs closing it twice, so a test that
    /// looks at the files first can close the log itself.
    fn open(path: &Path, max_bytes: u64) -> LogFile {
        match LogFile::open(path, max_bytes) {
            Ok(log) => log,
            Err(why) => panic!("Open({}, {max_bytes}): {why}", path.display()),
        }
    }

    /// Write all of it, and check that all of it went in — the line's time on
    /// the front included, since that is what reached the file as well.
    fn must_write(log: &LogFile, text: &str) {
        match log.write(text.as_bytes()) {
            Ok(written) => assert_eq!(
                written,
                TIME_FIELD.len() + text.len(),
                "a write of {} bytes of text put in {written}, which is not that \
                 many plus the time's {}",
                text.len(),
                TIME_FIELD.len()
            ),
            Err(why) => panic!("write of {} bytes: {why}", text.len()),
        }
    }

    /// Close the log so the test can look at the files it left.
    fn close_log(log: &LogFile) {
        if let Err(why) = log.close() {
            panic!("Close: {why}");
        }
    }

    /// What the path holds.
    fn content(path: &Path) -> String {
        fs::read_to_string(path).unwrap_or_else(|why| panic!("reading {}: {why}", path.display()))
    }

    /// Is this a time field — digits where digits belong, and the letters
    /// between them exactly where they belong?
    fn is_time_field(field: &str) -> bool {
        field.len() == TIME_FIELD.len()
            && field.bytes().enumerate().all(|(place, byte)| match place {
                4 | 7 => byte == b'-',
                10 => byte == b'T',
                13 | 16 => byte == b':',
                19 => byte == b'Z',
                20 => byte == b' ',
                _ => byte.is_ascii_digit(),
            })
    }

    /// The time at the front of a line belongs to the log rather than to the
    /// test, and its exact value moves with the clock, so a test says the text
    /// it wrote without the times. Every line of the file has to lead with one,
    /// or this says so: a log that dropped the times fails here rather than
    /// passing a text check by accident.
    fn without_times(text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while !rest.is_empty() {
            let line = match rest.find('\n') {
                Some(ends) => &rest[..ends + 1],
                None => rest,
            };
            let field = line.get(..TIME_FIELD.len()).unwrap_or_default();
            assert!(
                is_time_field(field),
                "a log line does not lead with the time: {line:?}"
            );
            out.push_str(&line[TIME_FIELD.len()..]);
            rest = &rest[line.len()..];
        }
        out
    }

    /// The names in the folder, sorted, so a test can say exactly how many
    /// files exist. At most two ever should: the log and the one before it.
    fn listed(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .unwrap_or_else(|why| panic!("reading {}: {why}", dir.display()))
            .map(|entry| {
                entry
                    .expect("the folder could not be listed")
                    .file_name()
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();
        names.sort();
        names
    }

    fn want_files(dir: &Path, want: &[&str]) {
        let want: Vec<String> = want.iter().map(|name| (*name).to_string()).collect();
        assert_eq!(listed(dir), want, "{} holds the wrong files", dir.display());
    }

    /// What the path holds, times taken off (see `without_times`).
    fn want_text(path: &Path, want: &str) {
        assert_eq!(
            without_times(&content(path)),
            want,
            "{} holds the wrong text after the line times",
            path.display()
        );
    }

    /// The calendar text at the points where its leap rules change the answer:
    /// the epoch, a leap day, the last second of a year, the day March starts
    /// in a century year that is not a leap year and the day before it, and
    /// the year divisible by 400 that is.
    #[test]
    fn the_utc_time_text_covers_the_days_the_leap_rules_change() {
        assert_eq!(utc_text(0), "1970-01-01T00:00:00Z");
        assert_eq!(utc_text(1_709_210_096), "2024-02-29T12:34:56Z");
        assert_eq!(utc_text(1_767_225_599), "2025-12-31T23:59:59Z");
        assert_eq!(utc_text(4_107_542_400), "2100-03-01T00:00:00Z");
        assert_eq!(utc_text(4_107_542_399), "2100-02-28T23:59:59Z");
        assert_eq!(utc_text(951_868_799), "2000-02-29T23:59:59Z");
    }

    /// Every line the log takes leads with the current UTC time, and the
    /// text follows it. The time is the clock's own rather than a fixed text:
    /// it is the second the line went in, give or take the two around it.
    #[test]
    fn every_line_leads_with_the_utc_time() {
        let dir = TempDir::new("log-time");
        let path = dir.join(LOG_NAME);

        let log = open(&path, 4096);
        must_write(&log, "first\n");
        must_write(&log, "second\n");
        close_log(&log);

        let text = content(&path);
        // without_times has insisted that both lines lead with a time-shaped
        // field; this says the first of them is now, to the second.
        assert_eq!(without_times(&text), "first\nsecond\n");
        let said = &text[..TIME_FIELD.len() - 1];
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("the clock is set before the epoch")
            .as_secs();
        assert!(
            (now.saturating_sub(2)..=now + 2).any(|second| said == utc_text(second)),
            "the line leads with {said}, which is not near the time ({})",
            utc_text(now)
        );
    }

    /// The limit counts the time on the front of a line as well as its text:
    /// on text alone these lines share the file with room to spare, and with
    /// each one's time on the front they fill it exactly, so the next moves
    /// the file aside.
    #[test]
    fn the_limit_counts_the_time_as_well_as_the_text() {
        let dir = TempDir::new("log-time-counts");
        let path = dir.join(LOG_NAME);
        const LINE: &str = "0123456789\n";
        const MAX_BYTES: u64 = 2 * (TIME_FIELD.len() as u64 + LINE.len() as u64);

        let log = open(&path, MAX_BYTES);
        must_write(&log, LINE);
        must_write(&log, LINE);
        want_files(dir.path(), &[LOG_NAME]);

        must_write(&log, "x\n");
        close_log(&log);

        want_text(&path, "x\n");
        want_text(
            &dir.join(format!("{LOG_NAME}.old")),
            &format!("{LINE}{LINE}"),
        );
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);
    }

    /// The log opens where it was asked for even when the folder is not there
    /// yet, and a log an earlier run left behind is added to rather than
    /// started over.
    #[test]
    fn creates_folder_and_appends() {
        let dir = TempDir::new("log-folder");
        let path = dir.join("logs").join(LOG_NAME);

        let log = open(&path, 1024);
        must_write(&log, "first line\n");
        close_log(&log);

        let log = open(&path, 1024);
        must_write(&log, "second line\n");
        close_log(&log);

        want_text(&path, "first line\nsecond line\n");
        want_files(dir.path(), &["logs"]);
    }

    /// The point a new file starts: only a write that would pass the limit moves
    /// the old file aside, and the numbers below are chosen so each file in turn
    /// is written up to the limit exactly — time and newline of each line
    /// included.
    #[test]
    fn starts_new_file_at_limit() {
        let dir = TempDir::new("log-limit");
        let path = dir.join(LOG_NAME);
        // One line of 31 text bytes and a newline, with its time on the front,
        // is the limit itself.
        const MAX_BYTES: u64 = 53;

        let log = open(&path, MAX_BYTES);
        // Filling the file to the limit is still within it, so nothing moves.
        let fill = format!("{}\n", "0123456789".repeat(3) + "0");
        must_write(&log, &fill);
        want_files(dir.path(), &[LOG_NAME]);

        // A byte more would pass the limit, so this file is moved aside whole
        // and the new line — its time and its byte together — lands in a new
        // one.
        must_write(&log, "x\n");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);

        // The new file counts from the 23 bytes the rotation put in it, not
        // from the old one's 53, so a line of 30 more reaches the limit on its
        // own before a second file moves aside.
        must_write(&log, "01234567\n");
        close_log(&log);

        want_text(&path, "x\n01234567\n");
        want_text(&dir.join(format!("{LOG_NAME}.old")), &fill);
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);
    }

    /// A third rotation replaces the older one instead of piling up: the last
    /// log before the current one is kept, and no file before that survives
    /// anywhere.
    #[test]
    fn keeps_only_one_old_file() {
        let dir = TempDir::new("log-one-old");
        let path = dir.join(LOG_NAME);
        const MAX_BYTES: u64 = 4;

        let log = open(&path, MAX_BYTES);
        must_write(&log, "aaaa\n");
        want_files(dir.path(), &[LOG_NAME]);
        must_write(&log, "bbbb\n");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);
        must_write(&log, "cccc\n");
        close_log(&log);

        want_text(&path, "cccc\n");
        want_text(&dir.join(format!("{LOG_NAME}.old")), "bbbb\n");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);
    }

    /// The limit counts what the file already held when it was opened, not only
    /// what this run has written: one line that would not pass the limit on its
    /// own still passes it when the file is already nearly full.
    #[test]
    fn counts_existing_size() {
        let dir = TempDir::new("log-existing");
        let path = dir.join(LOG_NAME);
        const MAX_BYTES: u64 = 40;

        // A log left by the run before this one, time on its line as that run
        // wrote it, and not open while it works.
        fs::write(&path, "2026-12-20T03:44:00Z 8 bytes!\n")
            .expect("the earlier log could not be written");

        let log = open(&path, MAX_BYTES);
        must_write(&log, "7 more!\n");
        close_log(&log);

        want_text(&path, "7 more!\n");
        want_text(&dir.join(format!("{LOG_NAME}.old")), "8 bytes!\n");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);
    }

    /// The two rules that keep a single huge line from costing a log: an empty
    /// file is never moved aside, so the line goes into it whole rather than
    /// rotating nothing away, and once that file is over the limit the next line
    /// moves it aside whole instead of cutting the line down or dropping the log
    /// it replaces.
    #[test]
    fn oversized_write_keeps_old_log() {
        let dir = TempDir::new("log-oversized");
        let path = dir.join(LOG_NAME);
        const MAX_BYTES: u64 = 10;
        const OVERSIZED: &str = "a line longer than the whole limit\n";

        let log = open(&path, MAX_BYTES);
        must_write(&log, OVERSIZED);
        // Nothing moved: the file was empty, so there was no log to replace.
        want_files(dir.path(), &[LOG_NAME]);

        must_write(&log, "next\n");
        close_log(&log);

        want_text(&dir.join(format!("{LOG_NAME}.old")), OVERSIZED);
        want_text(&path, "next\n");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);
    }

    /// A rotation Windows can refuse costs one write rather than the rest of the
    /// run: a log viewer or a virus scan holds one of the two files for a moment,
    /// the write that needed the rotation says so and the log keeps what it had,
    /// and a later write opens the log again at the size it really is and rotates
    /// properly. What Close stops, it stops for good.
    #[test]
    fn recovers_after_failed_rotation() {
        let dir = TempDir::new("log-blocked");
        let path = dir.join(LOG_NAME);
        const MAX_BYTES: u64 = 10;

        let log = open(&path, MAX_BYTES);
        must_write(&log, "0123456789\n");

        // Something in the way of the file the log moves to. A folder that is not
        // empty cannot be renamed over, on Windows or on a Mac, so this refuses
        // the rotation the same way on both.
        let blocked = dir.join(format!("{LOG_NAME}.old"));
        fs::create_dir_all(&blocked).expect("the blocked .old folder could not be made");
        let blocker = blocked.join("busy");
        fs::write(&blocker, "in the way").expect("the blocked .old folder could not be filled");

        // The line that needed the rotation is refused rather than written
        // somewhere else, and the log still holds what it held.
        match log.write(b"new\n") {
            Ok(_) => panic!("a write that needed a blocked rotation returned no error"),
            Err(why) => assert_ne!(
                why.kind(),
                CLOSED,
                "a blocked rotation gave {why}, which stops the log for good"
            ),
        }
        want_text(&path, "0123456789\n");

        // The next write tries again while the way is still blocked, and is
        // refused again rather than written past the limit.
        match log.write(b"later\n") {
            Ok(_) => panic!("a second write that needed a blocked rotation returned no error"),
            Err(why) => assert_ne!(
                why.kind(),
                CLOSED,
                "a second blocked rotation gave {why}, which stops the log for good"
            ),
        }
        want_text(&path, "0123456789\n");

        // The viewer or the scan has moved on.
        fs::remove_dir_all(&blocked).expect("the blocked .old folder could not be cleared");

        // This write opens the log again. It knows the size the log really has,
        // so it still rotates and moves the old text aside, rather than adding to
        // the end of a file that is already at the limit.
        must_write(&log, "new\n");
        close_log(&log);

        want_text(&path, "new\n");
        want_text(&dir.join(format!("{LOG_NAME}.old")), "0123456789\n");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);

        // Close is the end of it: no later write opens the log again.
        match log.write(b"after close") {
            Ok(_) => panic!("a write after Close said nothing"),
            Err(why) => assert_eq!(
                why.kind(),
                CLOSED,
                "write after Close gave {why}, want the log's own closed answer"
            ),
        }
        want_text(&path, "new\n");
    }
}
