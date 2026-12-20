//! The agent's log, in a file that keeps to a size limit. The windowless agent
//! has nowhere else to leave its errors and runs for weeks between restarts, so
//! the log has to stay small by itself: a rotation moves the current file aside
//! and starts again, and only the log and the one before it are ever kept.
//!
//! Two files is the most this ever keeps, and a write is never split between
//! them, which is what makes a rotated log readable on its own. A rotation
//! Windows can refuse — a viewer or a virus scan holding one of the files for a
//! moment — costs the one write that needed it rather than the rest of the run.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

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

    /// Write all of `text`, moving the file aside first when it would pass the
    /// limit. The answer is how much went in, so a write the limit refused
    /// reports itself the same way any refused write does.
    pub fn write(&self, text: &[u8]) -> io::Result<usize> {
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
        if open.size > 0 && open.size + text.len() as u64 > self.max_bytes {
            rotate(&self.path, &mut open)?;
        }
        let file = open.file.as_mut().expect("the log was opened just above");
        file.write_all(text)?;
        open.size += text.len() as u64;
        Ok(text.len())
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

#[cfg(test)]
mod tests {
    use super::LogFile;
    use crate::testutil::TempDir;
    use std::fs;
    use std::io::ErrorKind;
    use std::path::Path;

    // Tests write under a temporary folder and listen to nothing, so they run on
    // any computer. They also have to run on Windows, because only Windows
    // refuses to move a file that is still open.

    /// The log name every test shares.
    const LOG_NAME: &str = "agent.log";

    /// How `Write` answers once the log is closed. A rotation that was refused
    /// must not answer like this, because that would stop the log for good.
    const CLOSED: ErrorKind = ErrorKind::BrokenPipe;

    /// A log in the folder given. Nothing needs closing it twice, so a test that
    /// looks at the files first can close the log itself.
    fn open(path: &Path, max_bytes: u64) -> LogFile {
        match LogFile::open(path, max_bytes) {
            Ok(log) => log,
            Err(why) => panic!("Open({}, {max_bytes}): {why}", path.display()),
        }
    }

    /// Write all of it, and check that all of it went in.
    fn must_write(log: &LogFile, text: &str) {
        match log.write(text.as_bytes()) {
            Ok(written) => assert_eq!(
                written,
                text.len(),
                "a write of {} bytes put in {written}",
                text.len()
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

    fn want_text(path: &Path, want: &str) {
        assert_eq!(
            content(path),
            want,
            "{} holds the wrong text",
            path.display()
        );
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
    /// the old file aside, and the numbers below are chosen so the limit itself
    /// is written up to exactly once.
    #[test]
    fn starts_new_file_at_limit() {
        let dir = TempDir::new("log-limit");
        let path = dir.join(LOG_NAME);
        const MAX_BYTES: u64 = 10;

        let log = open(&path, MAX_BYTES);
        // Filling the file to the limit is still within it, so nothing moves.
        must_write(&log, "0123456789");
        want_files(dir.path(), &[LOG_NAME]);

        // One byte more would pass the limit, so this file is moved aside whole
        // and the byte lands in a new one.
        must_write(&log, "x");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);

        // The new file counts from nothing, so it reaches the limit on its own
        // before a second file moves aside.
        must_write(&log, "012345678");
        close_log(&log);

        want_text(&path, "x012345678");
        want_text(&dir.join(format!("{LOG_NAME}.old")), "0123456789");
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
        must_write(&log, "aaaa");
        want_files(dir.path(), &[LOG_NAME]);
        must_write(&log, "bbbb");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);
        must_write(&log, "cccc");
        close_log(&log);

        want_text(&path, "cccc");
        want_text(&dir.join(format!("{LOG_NAME}.old")), "bbbb");
        want_files(dir.path(), &[LOG_NAME, &format!("{LOG_NAME}.old")]);
    }

    /// The limit counts what the file already held when it was opened, not only
    /// what this run has written: one line that would not pass the limit on its
    /// own still passes it when the file is already nearly full.
    #[test]
    fn counts_existing_size() {
        let dir = TempDir::new("log-existing");
        let path = dir.join(LOG_NAME);
        const MAX_BYTES: u64 = 10;

        // A log left by the run before this one, and not open while it works.
        fs::write(&path, "8 bytes!").expect("the earlier log could not be written");

        let log = open(&path, MAX_BYTES);
        must_write(&log, "7 more!");
        close_log(&log);

        want_text(&path, "7 more!");
        want_text(&dir.join(format!("{LOG_NAME}.old")), "8 bytes!");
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
        const OVERSIZED: &str = "a line longer than the whole limit";

        let log = open(&path, MAX_BYTES);
        must_write(&log, OVERSIZED);
        // Nothing moved: the file was empty, so there was no log to replace.
        want_files(dir.path(), &[LOG_NAME]);

        must_write(&log, "next");
        close_log(&log);

        want_text(&dir.join(format!("{LOG_NAME}.old")), OVERSIZED);
        want_text(&path, "next");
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
        must_write(&log, "0123456789");

        // Something in the way of the file the log moves to. A folder that is not
        // empty cannot be renamed over, on Windows or on a Mac, so this refuses
        // the rotation the same way on both.
        let blocked = dir.join(format!("{LOG_NAME}.old"));
        fs::create_dir_all(&blocked).expect("the blocked .old folder could not be made");
        let blocker = blocked.join("busy");
        fs::write(&blocker, "in the way").expect("the blocked .old folder could not be filled");

        // The line that needed the rotation is refused rather than written
        // somewhere else, and the log still holds what it held.
        match log.write(b"new") {
            Ok(_) => panic!("a write that needed a blocked rotation returned no error"),
            Err(why) => assert_ne!(
                why.kind(),
                CLOSED,
                "a blocked rotation gave {why}, which stops the log for good"
            ),
        }
        want_text(&path, "0123456789");

        // The next write tries again while the way is still blocked, and is
        // refused again rather than written past the limit.
        match log.write(b"later") {
            Ok(_) => panic!("a second write that needed a blocked rotation returned no error"),
            Err(why) => assert_ne!(
                why.kind(),
                CLOSED,
                "a second blocked rotation gave {why}, which stops the log for good"
            ),
        }
        want_text(&path, "0123456789");

        // The viewer or the scan has moved on.
        fs::remove_dir_all(&blocked).expect("the blocked .old folder could not be cleared");

        // This write opens the log again. It knows the size the log really has,
        // so it still rotates and moves the old text aside, rather than adding to
        // the end of a file that is already at the limit.
        must_write(&log, "new");
        close_log(&log);

        want_text(&path, "new");
        want_text(&dir.join(format!("{LOG_NAME}.old")), "0123456789");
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
        want_text(&path, "new");
    }
}
