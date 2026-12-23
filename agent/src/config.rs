//! The agent's part of the local config: the `[agent]` table of a TOML file
//! that is never committed. Other tables in that file belong to other modules
//! and are left exactly as they are, comments included.

pub use crate::server::PAIRING_OPEN_MS;
use crate::server::{parse_listen, KeepError, Opening, Store};
use sidething_protocol::{Source, Token};
use std::fs::TryLockError;
use std::fs::{self, File};
use std::io::{self, Write};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
#[cfg(test)]
use std::time::Instant;
use toml_edit::{value, DocumentMut, Item, Table};

/// What is added to the config's name for the file that says pairing is open.
/// It holds the time it was opened, in Unix milliseconds, and a random id for
/// this opening. Named after the config, so two configs in one folder do not
/// open each other's pairing.
const PAIRING_ENDING: &str = ".pairing-open";

/// How long a writer waits for another writer's lock.
const LOCK_WAIT: Duration = Duration::from_secs(2);

/// What `[agent]` holds. Anything left out is `None`.
#[derive(Debug, PartialEq)]
pub struct AgentConfig {
    /// The `<rig>` in `agent:<rig>`.
    pub rig: Option<String>,
    /// The one address the WebSocket is served on.
    pub listen: Option<SocketAddr>,
    /// The shared secret, once a device has been paired.
    pub token: Option<Token>,
}

/// Read the file. The message names the path, never a value from the file.
pub fn load(path: &Path) -> Result<AgentConfig, String> {
    let text = fs::read_to_string(path)
        .map_err(|error| format!("could not read {}: {error}", path.display()))?;
    parse(&text).map_err(|problem| format!("{}: {problem}", path.display()))
}

pub fn parse(text: &str) -> Result<AgentConfig, String> {
    let document = read(text)?;
    let Some(agent) = document.get("agent") else {
        return Ok(AgentConfig {
            rig: None,
            listen: None,
            token: None,
        });
    };
    let agent = agent
        .as_table_like()
        .ok_or("`agent` must be a table, written as [agent]")?;
    let text_of = |key: &str| match agent.get(key) {
        None => Ok(None),
        Some(item) => match item.as_str() {
            Some(text) => Ok(Some(text)),
            None => Err(format!("`agent.{key}` must be a string in quotes")),
        },
    };

    let rig = text_of("rig")?.map(str::to_string);
    if let Some(rig) = &rig {
        if Source::parse(&format!("agent:{rig}")).is_err() {
            return Err("`agent.rig` may only hold a to z, 0 to 9 and -".to_string());
        }
    }
    let listen = text_of("listen")?
        .map(parse_listen)
        .transpose()
        .map_err(|problem| format!("`agent.listen`: {problem}"))?;
    let token = match text_of("token")? {
        None => None,
        // Said without the value, because this message goes to the log.
        Some(text) => Some(Token::new(text).ok_or(
            "`agent.token` is not the 64 hex characters the agent writes when a device pairs; \
             delete that line and pair again",
        )?),
    };
    Ok(AgentConfig { rig, listen, token })
}

/// The same config text with `agent.token` set, and nothing else touched.
pub fn with_token(text: &str, token: &Token) -> Result<String, String> {
    let mut document = read(text)?;
    let agent = document
        .entry("agent")
        .or_insert_with(|| Item::Table(Table::new()))
        .as_table_like_mut()
        .ok_or("`agent` must be a table, written as [agent]")?;
    agent.insert("token", value(token.expose()));
    Ok(document.to_string())
}

/// The same config text without `agent.token`, and whether it had one.
pub fn without_token(text: &str) -> Result<(String, bool), String> {
    let mut document = read(text)?;
    let had = match document.get_mut("agent") {
        None => false,
        Some(agent) => agent
            .as_table_like_mut()
            .ok_or("`agent` must be a table, written as [agent]")?
            .remove("token")
            .is_some(),
    };
    Ok((document.to_string(), had))
}

fn read(text: &str) -> Result<DocumentMut, String> {
    // The parser's own message quotes the line, which may be the token's.
    text.parse::<DocumentMut>()
        .map_err(|_| "this is not valid TOML".to_string())
}

fn invalid(problem: String) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, problem)
}

/// The config's text, or nothing when there is no file yet.
fn text_at(path: &Path) -> io::Result<String> {
    match fs::read_to_string(path) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(String::new()),
        read => read,
    }
}

/// One writer at a time: `pair` and `unpair` in one program and the agent
/// keeping a new token in another must not lose each other's change.
///
/// The lock is the operating system's lock on a file next to the config
/// (`File::try_lock`, in the standard library since Rust 1.89). It belongs to
/// the open file, so it goes when its holder does, however that happens: there
/// is nothing left behind to judge the age of, and nothing for two waiters to
/// take from each other. The file itself stays; it is empty.
struct Lock(#[allow(dead_code)] File);

impl Lock {
    /// For a writer: nobody else writes or reads meanwhile.
    fn take(config: &Path) -> io::Result<Lock> {
        let lock = Lock::wait(config, File::try_lock)?;
        Lock::sweep(config);
        Ok(lock)
    }

    /// For a reader: writers wait, other readers do not. What is read under
    /// it is never half of a writer's change.
    fn shared(config: &Path) -> io::Result<Lock> {
        Lock::wait(config, File::try_lock_shared)
    }

    fn wait(config: &Path, lock: fn(&File) -> Result<(), TryLockError>) -> io::Result<Lock> {
        // Every failure names the lock file: it is not the file the person
        // thinks of when the config "cannot be read".
        let path = beside(config, ".lock");
        let named = |error: io::Error| {
            let problem = format!("the lock file {}: {error}", path.display());
            io::Error::new(error.kind(), problem)
        };
        fs::create_dir_all(folder_of(config)).map_err(named)?;
        let file = File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(&path)
            .map_err(named)?;
        let mut waited = Duration::ZERO;
        loop {
            match lock(&file) {
                Ok(()) => break,
                Err(TryLockError::Error(error)) => return Err(named(error)),
                Err(TryLockError::WouldBlock) if waited >= LOCK_WAIT => {
                    let busy = io::Error::other("another program is changing the config");
                    let problem = format!("the lock file {}: {busy}", path.display());
                    return Err(io::Error::new(io::ErrorKind::WouldBlock, problem));
                }
                Err(TryLockError::WouldBlock) => {}
            }
            let step = Duration::from_millis(20);
            std::thread::sleep(step);
            waited += step;
        }
        Ok(Lock(file))
    }

    /// Remove what a writer that crashed half way left next to the config:
    /// half-written configs and pairing files older than a minute. The first
    /// may hold a token.
    fn sweep(config: &Path) {
        let Some(name) = config.file_name().and_then(|name| name.to_str()) else {
            return;
        };
        // Only the names this program writes: `.new.<process>.<count>` after
        // the config's name or the pairing file's. A file somebody else keeps
        // under a name that merely starts the same is theirs.
        let starts = [
            format!("{name}.new."),
            format!("{name}{PAIRING_ENDING}.new."),
        ];
        let digits =
            |part: &str| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit());
        let is_ours = |file: &str| {
            let numbers = starts
                .iter()
                .find_map(|start| file.strip_prefix(start.as_str()));
            let numbers = numbers.and_then(|rest| rest.split_once('.'));
            numbers.is_some_and(|(process, count)| digits(process) && digits(count))
        };
        let folder = folder_of(config);
        for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
            let made = entry.metadata().and_then(|file| file.modified());
            let is_old = made.is_ok_and(|made| {
                made.elapsed()
                    .is_ok_and(|age| age > Duration::from_secs(60))
            });
            if is_old && entry.file_name().to_str().is_some_and(is_ours) {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
}

/// The folder a file is in. A bare file name has an empty parent, which names
/// no folder that can be read or made: that is the current one.
fn folder_of(file: &Path) -> &Path {
    match file.parent() {
        Some(folder) if !folder.as_os_str().is_empty() => folder,
        _ => Path::new("."),
    }
}

/// `config` with `ending` added to its name.
fn beside(config: &Path, ending: &str) -> PathBuf {
    let mut name = config.as_os_str().to_os_string();
    name.push(ending);
    PathBuf::from(name)
}

/// Replace the file at `path` with `text`. It goes to a file next to it first,
/// under a name no other writer uses, is flushed to the disk, and is then
/// moved over the old one, so a crash or a power cut part way leaves the old
/// file whole.
fn replace(path: &Path, text: &str) -> io::Result<()> {
    static COUNT: AtomicU64 = AtomicU64::new(0);
    fs::create_dir_all(folder_of(path))?;
    let count = COUNT.fetch_add(1, Ordering::Relaxed);
    let new = beside(path, &format!(".new.{}.{count}", std::process::id()));
    let written = File::create_new(&new).and_then(|mut file| {
        file.write_all(text.as_bytes())?;
        file.sync_all()
    });
    let moved = written.and_then(|()| fs::rename(&new, path));
    if moved.is_err() {
        // It may hold the token, so it does not stay behind.
        let _ = fs::remove_file(&new);
    }
    moved
}

/// Put the token in the file, making the file and its folder when there is
/// none. The agent itself stores only through [`keep_token`].
#[cfg(test)]
fn store_token(path: &Path, token: &Token) -> io::Result<()> {
    let _lock = Lock::take(path)?;
    let after = with_token(&text_at(path)?, token).map_err(invalid)?;
    replace(path, &after)
}

/// What the agent does when a device has proved a new token: store it, but
/// only if the pairing it was offered in is still the open one and no other
/// token is there, and close that pairing. All of it under the lock that
/// `pair` and `unpair` take too, so one that ran first wins and one that runs
/// after finds the token.
///
/// The same token being there already is success: the device proved it on two
/// links, and the first of them stored it. The pairing is closed before the
/// token is written, so a pairing that cannot be closed stores nothing. When
/// the write then fails, the pairing stays closed and nothing is paired: the
/// person opens pairing again.
///
/// Readers take the same lock, shared, so none of them sees the moment
/// between the pairing being closed and the token being written.
#[cfg(test)]
fn keep_token(path: &Path, token: &Token, window: &str, until: Instant) -> Result<(), KeepError> {
    keep_token_unless(path, token, window, || Instant::now() > until)
}

/// Store the token unless `too_late` says so: asked when the lock is had and
/// again right before anything is changed. Whoever asked for the write may
/// have stopped waiting, or the pairing may have ended meanwhile.
pub fn keep_token_unless(
    path: &Path,
    token: &Token,
    window: &str,
    too_late: impl Fn() -> bool,
) -> Result<(), KeepError> {
    let _lock = Lock::take(path).map_err(KeepError::Failed)?;
    if too_late() {
        return Err(KeepError::NotWanted);
    }
    let before = text_at(path).map_err(KeepError::Failed)?;
    let failed = |problem: String| KeepError::Failed(invalid(problem));
    match parse(&before).map_err(failed)?.token {
        Some(stored) if stored == *token => return Ok(()),
        Some(_) => return Err(KeepError::AlreadyPaired),
        None => {}
    }
    if !window_exists(path, window).map_err(KeepError::Failed)? {
        return Err(KeepError::WindowClosed);
    }
    let after = with_token(&before, token).map_err(failed)?;
    // Asked again here, right before anything is changed: the reads above
    // may have stalled. This narrows the gap and cannot close it. Once the
    // pairing file is being removed and the new config moved into place,
    // that finishes, however long the disk takes over it.
    if too_late() {
        return Err(KeepError::NotWanted);
    }
    close_pairing(path).map_err(KeepError::Failed)?;
    replace(path, &after).map_err(KeepError::Failed)
}

/// What `unpair` found and did.
#[derive(Debug, PartialEq, Eq)]
pub struct Unpaired {
    /// There was a token, and it is gone.
    pub had_token: bool,
    /// Pairing was open, and it is closed.
    pub closed_pairing: bool,
}

/// Take the token out of the file and close pairing, which also takes back an
/// offer that is out. The token goes first, so that a pairing file that cannot
/// be removed still leaves the agent unpaired, and that failure is returned:
/// pairing may then still be open.
pub fn remove_token(path: &Path) -> io::Result<Unpaired> {
    let _lock = Lock::take(path)?;
    let (after, had_token) = without_token(&text_at(path)?).map_err(invalid)?;
    if had_token {
        replace(path, &after)?;
    }
    let closed_pairing = close_pairing(path).map_err(|error| {
        let token = match had_token {
            true => "the token was removed, but ",
            false => "",
        };
        let file = pairing_file(path);
        let problem = format!(
            "{token}pairing may still be open: {} could not be removed: {error}",
            file.display()
        );
        io::Error::new(error.kind(), problem)
    })?;
    Ok(Unpaired {
        had_token,
        closed_pairing,
    })
}

/// The token in the file, or none when the file or the line is not there.
pub fn token_at(path: &Path) -> io::Result<Option<Token>> {
    Ok(parse(&text_at(path)?).map_err(invalid)?.token)
}

/// The file that says pairing is open for this config, and for no other.
pub fn pairing_file(config: &Path) -> PathBuf {
    beside(config, PAIRING_ENDING)
}

/// Open pairing: what `side-agent-setup pair` does. The running agent looks
/// for the file when a device with no token says hello. Returns the id of
/// this opening, which is new every time.
///
/// It takes the lock, so it cannot land between the look and the write of an
/// agent that is storing a token or closing a pairing: either that pairing is
/// finished first, or this one replaces it first and the agent finds its own
/// gone.
///
/// Nothing here checks who may write the file. Under `%LOCALAPPDATA%`, the
/// default, Windows lets only this person's programs do so. A config named by
/// `SIDETHING_CONFIG` is only as closed as the folder it is put in.
///
/// A config that holds a token is not opened. That is looked at here, under
/// the lock, so a device that finishes pairing at this moment is seen.
pub fn open_pairing(config: &Path, now_ms: u64) -> Result<String, OpenError> {
    let _lock = Lock::take(config)?;
    if token_at(config)?.is_some() {
        return Err(OpenError::AlreadyPaired);
    }
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
    let id: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    replace(&pairing_file(config), &format!("{now_ms} {id}"))?;
    Ok(id)
}

/// Why pairing was not opened.
#[derive(Debug)]
pub enum OpenError {
    /// The config holds a token. Told apart from every other failure by its
    /// own name, not by a kind of error that other things can have too.
    AlreadyPaired,
    Failed(io::Error),
}

impl From<io::Error> for OpenError {
    fn from(error: io::Error) -> OpenError {
        OpenError::Failed(error)
    }
}

/// The time and the id in the pairing file, whatever its age. None when there
/// is no file, or it does not hold a pairing. A file that is there and cannot
/// be read is an error: that is not the same as "pairing is closed".
pub fn opening(config: &Path) -> io::Result<Option<Opening>> {
    let text = match fs::read_to_string(pairing_file(config)) {
        Ok(text) => text,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    let parsed = text.trim().split_once(' ').and_then(|(opened, id)| {
        let id_is_hex = !id.is_empty() && id.bytes().all(|byte| byte.is_ascii_hexdigit());
        let opened_ms = opened.parse().ok()?;
        id_is_hex.then(|| Opening {
            opened_ms,
            id: id.to_string(),
        })
    });
    Ok(parsed)
}

/// The id of the pairing that was opened no more than [`PAIRING_OPEN_MS`] ago.
/// A time in the future is not believed, so a bad file cannot hold pairing open.
#[cfg(test)]
pub(crate) fn pairing_window(config: &Path, now_ms: u64) -> Option<String> {
    opening(config).ok()??.fresh_at(now_ms)
}

#[cfg(test)]
pub(crate) fn pairing_is_open(config: &Path, now_ms: u64) -> bool {
    pairing_window(config, now_ms).is_some()
}

/// Whether the pairing with this id is still there, whatever its age: it was
/// fresh when the offer was made, and a slow press must not undo it. `unpair`
/// and a new `pair` both make this false.
pub fn window_exists(config: &Path, window: &str) -> io::Result<bool> {
    Ok(opening(config)?.is_some_and(|open| open.id == window))
}

/// Remove the pairing file. True when there was one. A file that is not there
/// is closed already; a file that cannot be removed is an error, because
/// pairing is then still open. Callers hold the lock.
fn close_pairing(config: &Path) -> io::Result<bool> {
    match fs::remove_file(pairing_file(config)) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

/// Close the pairing with this id, and leave a newer one alone. Under the
/// lock, which `pair` takes as well, so the look and the removal cannot have
/// a new pairing between them.
pub fn close_window(config: &Path, window: &str) -> io::Result<()> {
    let _lock = Lock::take(config)?;
    if window_exists(config, window)? {
        close_pairing(config)?;
    }
    Ok(())
}

/// Whether a folder above the file holds `.git`. The token is written into
/// the config, so one in a repository has to be an ignored file.
pub fn in_git_work_tree(config: &Path) -> bool {
    let absolute = std::path::absolute(config).unwrap_or_else(|_| config.to_path_buf());
    absolute
        .ancestors()
        .skip(1)
        .any(|folder| folder.join(".git").exists())
}

/// Whether an error says that nothing can be written where the config is: no
/// permission, or a volume that is read-only as a whole.
fn cannot_write_here(kind: io::ErrorKind) -> bool {
    matches!(
        kind,
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem
    )
}

/// The agent's store: the config file it was started from.
pub struct ConfigFile {
    path: PathBuf,
    /// Where it says, once, that it reads without the lock.
    log: Option<crate::server::Log>,
    said_unlocked: std::sync::atomic::AtomicBool,
}

impl ConfigFile {
    pub fn new(path: impl Into<PathBuf>) -> ConfigFile {
        ConfigFile {
            path: path.into(),
            log: None,
            said_unlocked: std::sync::atomic::AtomicBool::new(false),
        }
    }

    /// The same, with a log to say things in.
    pub fn logging(path: impl Into<PathBuf>, log: crate::server::Log) -> ConfigFile {
        ConfigFile {
            log: Some(log),
            ..ConfigFile::new(path)
        }
    }
}

impl Store for ConfigFile {
    /// Both under the readers' lock, so they are from the same moment and
    /// never from the middle of a writer's change.
    ///
    /// The lock is a file that has to be opened for writing. Where the agent
    /// may read the config's folder and not write in it, that cannot be
    /// done, and nothing of the agent's can write the config there either:
    /// the config is read without the lock then, and the log says so once.
    fn read(&self) -> (io::Result<Option<Token>>, io::Result<Option<Opening>>) {
        match Lock::shared(&self.path) {
            Ok(_lock) => (token_at(&self.path), opening(&self.path)),
            Err(error) if cannot_write_here(error.kind()) => {
                if !self.said_unlocked.swap(true, Ordering::Relaxed) {
                    if let Some(log) = &self.log {
                        log(&format!(
                            "reading the config without its lock, which cannot be opened for \
                             writing ({error}); pairing and unpairing will not work here"
                        ));
                    }
                }
                (token_at(&self.path), opening(&self.path))
            }
            Err(error) => {
                let again = io::Error::new(error.kind(), error.to_string());
                (Err(error), Err(again))
            }
        }
    }

    fn keep(
        &self,
        token: &Token,
        window: &str,
        wanted: &(dyn Fn() -> bool + Sync),
    ) -> Result<(), KeepError> {
        keep_token_unless(&self.path, token, window, || !wanted())
    }

    fn close_pairing(&self, window: &str) -> io::Result<()> {
        close_window(&self.path, window)
    }
}

#[cfg(test)]
mod tests {
    use super::{
        close_pairing, close_window, folder_of, in_git_work_tree, keep_token, keep_token_unless,
        load, open_pairing, opening, pairing_file, pairing_is_open, pairing_window, parse,
        remove_token, store_token, token_at, with_token, AgentConfig, ConfigFile, Lock, OpenError,
        PAIRING_OPEN_MS,
    };

    /// Whether this pairing is the open one, in a test where the file reads.
    fn window_exists(config: &std::path::Path, window: &str) -> bool {
        super::window_exists(config, window).unwrap()
    }
    use crate::server::KeepError;
    use crate::testutil::TempDir;
    use sidething_protocol::Token;
    use std::fs;

    /// The files in a folder, by name.
    fn names(folder: &std::path::Path) -> Vec<String> {
        let entries = fs::read_dir(folder).unwrap();
        let mut names: Vec<String> = entries
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    /// A deadline no test reaches.
    fn soon() -> std::time::Instant {
        std::time::Instant::now() + std::time::Duration::from_secs(60)
    }

    fn token(text: &str) -> Token {
        Token::new(text).unwrap()
    }

    const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    #[test]
    fn reads_the_agent_table_and_ignores_the_rest() {
        let text = format!(
            "[device]\nwake_word = \"side\"\n\n[agent]\nrig = \"rig-2\"\n\
             listen = \"127.0.0.1:7420\"\ntoken = \"{TOKEN}\"\n\n[[rigs]]\nname = \"desktop\"\n"
        );
        let config = parse(&text).unwrap();
        assert_eq!(config.rig.as_deref(), Some("rig-2"));
        assert_eq!(config.listen, Some("127.0.0.1:7420".parse().unwrap()));
        assert_eq!(config.token, Some(token(TOKEN)));
    }

    #[test]
    fn everything_in_the_agent_table_is_optional() {
        let nothing = AgentConfig {
            rig: None,
            listen: None,
            token: None,
        };
        for text in ["", "[device]\nwake_word = \"side\"\n", "[agent]\n"] {
            assert_eq!(parse(text).unwrap(), nothing, "{text:?}");
        }
    }

    #[test]
    fn a_wildcard_or_a_name_as_listen_address_is_refused_when_the_config_is_read() {
        for listen in ["0.0.0.0:7420", "[::]:7420", "<desktop-usb-ip>:7420"] {
            let problem = parse(&format!("[agent]\nlisten = \"{listen}\"\n")).unwrap_err();
            assert!(problem.contains("agent.listen"), "{problem}");
        }
    }

    #[test]
    fn bad_values_are_refused_without_being_repeated() {
        let almost = &TOKEN[1..];
        for (text, names) in [
            ("[agent]\nrig = \"My Rig\"\n".to_string(), "agent.rig"),
            ("[agent]\nrig = 7\n".to_string(), "agent.rig"),
            ("[agent]\nlisten = 7420\n".to_string(), "agent.listen"),
            ("agent = \"desktop\"\n".to_string(), "`agent`"),
            ("[agent]\ntoken = \"\"\n".to_string(), "agent.token"),
            (format!("[agent]\ntoken = \"{almost}\"\n"), "agent.token"),
            (format!("[agent]\ntoken = \"{almost}G\"\n"), "agent.token"),
            (format!("[agent]\ntoken = \"{almost}\n"), "not valid TOML"),
        ] {
            let problem = parse(&text).unwrap_err();
            assert!(problem.contains(names), "{problem:?} lacks {names:?}");
            assert!(!problem.contains(almost), "{problem:?} repeats the token");
        }
    }

    #[test]
    fn setting_the_token_keeps_every_other_line_as_it_was() {
        let before = "# my notes\n[device]\nwake_word = \"side\" # keep\n\n[agent]\n\
                      # the USB link\nlisten = \"127.0.0.1:7420\"\n\n[[rigs]]\nname = \"desktop\"\n";
        let after = with_token(before, &token(TOKEN)).unwrap();
        let expected = before.replace(
            "listen = \"127.0.0.1:7420\"\n",
            &format!("listen = \"127.0.0.1:7420\"\ntoken = \"{TOKEN}\"\n"),
        );
        assert_eq!(after, expected);

        // Pairing again replaces the old token and adds no second line.
        let other = token(&TOKEN.replace('0', "f"));
        let again = with_token(&after, &other).unwrap();
        assert_eq!(parse(&again).unwrap().token, Some(other));
        assert_eq!(again.matches("token =").count(), 1);
        assert!(with_token("agent = 1\n", &token(TOKEN)).is_err());
    }

    #[test]
    fn storing_writes_the_file_and_makes_it_when_there_is_none() {
        let dir = TempDir::new("config-store");
        let path = dir.join("side-agent").join("local.toml");
        assert!(load(&path).unwrap_err().contains("could not read"));

        store_token(&path, &token(TOKEN)).unwrap();
        assert_eq!(load(&path).unwrap().token, Some(token(TOKEN)));

        fs::write(&path, "[agent]\nlisten = \"127.0.0.1:7420\" # usb\n").unwrap();
        store_token(&path, &token(TOKEN)).unwrap();
        let config = load(&path).unwrap();
        assert_eq!(config.token, Some(token(TOKEN)));
        assert!(config.listen.is_some());
        assert!(fs::read_to_string(&path).unwrap().contains("# usb"));
        // Only the config is left: the file it was written to first is gone.
        assert_eq!(
            names(path.parent().unwrap()),
            ["local.toml", "local.toml.lock"]
        );
    }

    #[test]
    fn a_config_that_cannot_be_read_as_toml_is_left_alone() {
        let dir = TempDir::new("config-broken");
        let path = dir.join("local.toml");
        fs::write(&path, "[agent\n").unwrap();
        assert!(store_token(&path, &token(TOKEN)).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "[agent\n");
        assert_eq!(names(dir.path()), ["local.toml", "local.toml.lock"]);
    }

    #[test]
    fn taking_the_token_out_unpairs_and_keeps_every_other_line() {
        let dir = TempDir::new("config-unpair");
        let path = dir.join("local.toml");
        assert!(!remove_token(&path).unwrap().had_token, "no file, no token");
        assert!(!path.exists(), "and no file is made for it");

        let without =
            "[agent]\nlisten = \"127.0.0.1:7420\" # usb\n\n[device]\nwake_word = \"side\"\n";
        fs::write(&path, without).unwrap();
        assert!(!remove_token(&path).unwrap().had_token);
        store_token(&path, &token(TOKEN)).unwrap();
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));

        assert!(remove_token(&path).unwrap().had_token);
        assert_eq!(token_at(&path).unwrap(), None);
        assert_eq!(fs::read_to_string(&path).unwrap(), without);

        fs::write(&path, "[agent\n").unwrap();
        assert!(
            token_at(&path).is_err(),
            "a broken config is not 'unpaired'"
        );
        assert!(remove_token(&path).is_err());
    }

    #[test]
    fn pairing_is_open_for_two_minutes_after_it_was_opened_and_not_otherwise() {
        let dir = TempDir::new("config-pairing");
        let config = dir.join("side-agent").join("local.toml");
        let opened = 1_766_140_000_000;
        assert!(!pairing_is_open(&config, opened), "nobody opened it");

        let id = open_pairing(&config, opened).unwrap();
        assert!(dir
            .join("side-agent")
            .join("local.toml.pairing-open")
            .is_file());
        assert_eq!(pairing_window(&config, opened), Some(id.clone()));
        assert_eq!(id.len(), 32);
        // Its age is not what says whether it still exists.
        assert!(window_exists(&config, &id));
        assert!(!window_exists(&config, "0123"));
        assert!(!window_exists(&config, ""));
        assert!(pairing_is_open(&config, opened));
        assert!(pairing_is_open(&config, opened + PAIRING_OPEN_MS));
        assert!(!pairing_is_open(&config, opened + PAIRING_OPEN_MS + 1));
        assert!(
            !pairing_is_open(&config, opened - 1),
            "opened in the future"
        );
        assert_eq!(PAIRING_OPEN_MS, 120_000);

        // Opening again is a new pairing: the old id is gone.
        let again = open_pairing(&config, opened).unwrap();
        assert_ne!(again, id);
        assert!(!window_exists(&config, &id) && window_exists(&config, &again));

        close_pairing(&config).unwrap();
        assert!(!pairing_is_open(&config, opened));
        assert!(!window_exists(&config, &again));
        assert!(
            !close_pairing(&config).unwrap(),
            "closing what is closed is fine"
        );

        let junk = [
            "",
            "soon",
            "-5 ab",
            "1e99 ab",
            "18446744073709551616 ab",
            "5",
            "5 ",
            "5 x y",
        ];
        for junk in junk {
            fs::write(dir.join("side-agent").join("local.toml.pairing-open"), junk).unwrap();
            assert!(!pairing_is_open(&config, opened), "{junk:?}");
            assert!(!window_exists(&config, ""), "{junk:?}");
        }
    }

    #[test]
    fn a_config_under_a_git_folder_is_noticed() {
        let dir = TempDir::new("config-git");
        let inside = dir.join("repo").join("config");
        fs::create_dir_all(&inside).unwrap();
        // The temporary folder itself may sit in a work tree on a dev machine,
        // so the two cases are compared instead of each being asserted alone.
        let before = in_git_work_tree(&inside.join("local.toml"));
        fs::create_dir(dir.join("repo").join(".git")).unwrap();
        assert!(in_git_work_tree(&inside.join("local.toml")));
        assert!(in_git_work_tree(&dir.join("repo").join("local.toml")));
        assert_eq!(in_git_work_tree(&dir.join("other.toml")), before);
    }

    /// A token is kept only in the pairing it was offered in,
    /// and never over another.
    #[test]
    fn a_token_is_kept_only_in_its_own_pairing_and_never_over_another() {
        let dir = TempDir::new("config-keep");
        let path = dir.join("local.toml");
        let other = token(&TOKEN.replace('0', "f"));
        let closed = |kept| matches!(kept, Err(KeepError::WindowClosed));

        // Nobody opened pairing.
        assert!(closed(keep_token(&path, &token(TOKEN), "abcd", soon())));
        // `unpair` ran between the offer and the proof.
        let window = open_pairing(&path, 5).unwrap();
        remove_token(&path).unwrap();
        assert!(closed(keep_token(&path, &token(TOKEN), &window, soon())));
        // `pair` ran again: the old offer is not this pairing's.
        let old = open_pairing(&path, 5).unwrap();
        let new = open_pairing(&path, 6).unwrap();
        assert!(closed(keep_token(&path, &token(TOKEN), &old, soon())));
        assert_eq!(token_at(&path).unwrap(), None);

        // The open pairing keeps its token, however old it has become, and is closed by it.
        assert!(keep_token(&path, &token(TOKEN), &new, soon()).is_ok());
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));
        assert!(!window_exists(&path, &new));

        // A second device does not replace the first, even with a pairing
        // file that somebody put there by hand. `pair` itself refuses.
        let refused = open_pairing(&path, 7).unwrap_err();
        assert!(matches!(refused, OpenError::AlreadyPaired), "{refused:?}");
        assert!(
            !pairing_is_open(&path, 7),
            "pairing was opened on a paired config"
        );
        fs::write(pairing_file(&path), "7 abcd").unwrap();
        let kept = keep_token(&path, &other, "abcd", soon());
        assert!(matches!(kept, Err(KeepError::AlreadyPaired)), "{kept:?}");
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));
    }

    /// Two writers take turns, and neither leaves a file behind.
    #[test]
    fn writers_take_turns_and_leave_nothing_behind() {
        let dir = TempDir::new("config-lock");
        let path = dir.join("local.toml");
        fs::write(&path, "[agent]\nrig = \"desktop\"\n").unwrap();

        let held = Lock::take(&path).unwrap();
        let started = std::time::Instant::now();
        let blocked = store_token(&path, &token(TOKEN)).unwrap_err();
        assert_eq!(blocked.kind(), std::io::ErrorKind::WouldBlock);
        assert!(started.elapsed() >= super::LOCK_WAIT, "it waited its turn");
        assert_eq!(token_at(&path).unwrap(), None);
        drop(held);

        // Many at once: every write lands whole, and the last state is one of them.
        let writers: Vec<_> = (0..8)
            .map(|turn| {
                let path = path.clone();
                std::thread::spawn(move || match turn % 2 {
                    0 => store_token(&path, &token(TOKEN)).unwrap(),
                    _ => drop(remove_token(&path).unwrap()),
                })
            })
            .collect();
        for writer in writers {
            writer.join().unwrap();
        }
        let config = load(&path).unwrap();
        assert_eq!(config.rig.as_deref(), Some("desktop"));
        assert_eq!(
            names(dir.path()),
            ["local.toml", "local.toml.lock"],
            "no half-written file"
        );
    }

    /// Closing a pairing by its id leaves a newer one alone.
    #[test]
    fn a_pairing_is_closed_by_its_id_and_a_newer_one_is_left_open() {
        let dir = TempDir::new("config-close");
        let path = dir.join("local.toml");
        let old = open_pairing(&path, 5).unwrap();
        let new = open_pairing(&path, 6).unwrap();
        close_window(&path, &old).unwrap();
        assert!(window_exists(&path, &new), "the newer pairing was closed");
        close_window(&path, &new).unwrap();
        assert!(!pairing_is_open(&path, 6));
        close_window(&path, &new).unwrap(); // Nothing left to close.
        assert_eq!(
            names(dir.path()),
            ["local.toml.lock"],
            "only the empty lock file"
        );
    }

    fn dated(path: &std::path::Path, seconds_from_now: i64) {
        let now = std::time::SystemTime::now();
        let shift = std::time::Duration::from_secs(seconds_from_now.unsigned_abs());
        let when = if seconds_from_now < 0 {
            now - shift
        } else {
            now + shift
        };
        let file = fs::File::options().write(true).open(path).unwrap();
        file.set_modified(when).unwrap();
    }

    /// The lock is the operating system's, on an open file. A lock file
    /// that a dead program left is nobody's lock, whatever its date; a lock
    /// that is held is nobody else's, whatever the date of its file.
    #[test]
    fn a_lock_file_without_a_holder_is_free_and_a_held_lock_is_never_taken_over() {
        let dir = TempDir::new("config-stale");
        let path = dir.join("local.toml");
        let lock = dir.join("local.toml.lock");
        for age in [-3600, 3600] {
            fs::write(&lock, "").unwrap();
            dated(&lock, age);
            let started = std::time::Instant::now();
            store_token(&path, &token(TOKEN)).unwrap();
            assert!(started.elapsed() < super::LOCK_WAIT, "it waited on nobody");
        }

        // A holder that has been at it for an hour, by the file's date, still
        // holds it: nobody decides that it is "stale" and writes next to it.
        let held = Lock::take(&path).unwrap();
        dated(&lock, -3600);
        for _ in 0..2 {
            let blocked = remove_token(&path).unwrap_err();
            assert_eq!(blocked.kind(), std::io::ErrorKind::WouldBlock);
        }
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));
        // It goes with its holder, at once.
        drop(held);
        let started = std::time::Instant::now();
        assert!(remove_token(&path).unwrap().had_token);
        assert!(started.elapsed() < super::LOCK_WAIT);
        store_token(&path, &token(TOKEN)).unwrap();

        // What a crashed writer left next to the config goes with the next write.
        let old = dir.join("local.toml.new.1.1");
        let fresh = dir.join("local.toml.new.1.2");
        // A half-written pairing file is the agent's as well.
        let old_pairing = dir.join("local.toml.pairing-open.new.7.3");
        fs::write(&old_pairing, "5 abcd").unwrap();
        dated(&old_pairing, -120);
        // Old as well, and not the agent's: they only start the same way.
        let kept = [
            "notes.toml.new.1.1",
            "local.toml.new.backup",
            "local.toml.new.1",
            "local.toml.new.1.x",
            "local.toml.new..2",
            "local.toml.new.1.2.3",
        ];
        fs::write(&old, "token").unwrap();
        fs::write(&fresh, "token").unwrap();
        dated(&old, -120);
        for name in kept {
            fs::write(dir.join(name), "mine").unwrap();
            dated(&dir.join(name), -120);
        }
        assert!(remove_token(&path).unwrap().had_token);
        assert!(!old.exists(), "an old half-written config was left");
        assert!(
            !old_pairing.exists(),
            "an old half-written pairing file was left"
        );
        assert!(fresh.exists(), "a write that may be under way was removed");
        // A config given by its bare name is in the current folder, which is
        // where its left-overs are looked for and its lock is made.
        assert_eq!(
            folder_of(std::path::Path::new("local.toml")),
            std::path::Path::new(".")
        );
        assert_eq!(folder_of(&path), dir.path());
        for name in kept {
            assert!(
                dir.join(name).exists(),
                "{name} is not the agent's to remove"
            );
        }
    }

    /// Many writers at once, each reading the file and writing it back.
    /// With one at a time nothing is lost; with two at once a line would be.
    #[test]
    fn writers_that_read_and_write_back_never_run_at_the_same_time() {
        let dir = TempDir::new("config-exclusive");
        let path = dir.join("local.toml");
        let log = dir.join("turns.txt");
        fs::write(&log, "").unwrap();
        let writers: Vec<_> = (0..12)
            .map(|turn| {
                let (path, log) = (path.clone(), log.clone());
                std::thread::spawn(move || {
                    let _lock = Lock::take(&path).unwrap();
                    let before = fs::read_to_string(&log).unwrap();
                    std::thread::sleep(std::time::Duration::from_millis(10));
                    fs::write(&log, format!("{before}{turn}\n")).unwrap();
                })
            })
            .collect();
        for writer in writers {
            writer.join().unwrap();
        }
        assert_eq!(fs::read_to_string(&log).unwrap().lines().count(), 12);
    }

    /// `pair` waits its turn like every other writer, so it cannot land
    /// between an agent's look at the pairing and its write.
    #[test]
    fn opening_pairing_takes_the_lock() {
        let dir = TempDir::new("config-open-lock");
        let path = dir.join("local.toml");
        let old = open_pairing(&path, 5).unwrap();

        let held = Lock::take(&path).unwrap();
        let blocked = open_pairing(&path, 6).unwrap_err();
        let OpenError::Failed(blocked) = blocked else {
            panic!("a busy lock is not 'already paired'");
        };
        assert_eq!(blocked.kind(), std::io::ErrorKind::WouldBlock);
        assert!(
            window_exists(&path, &old),
            "the pairing changed under the lock"
        );
        drop(held);
        let new = open_pairing(&path, 6).unwrap();
        assert!(window_exists(&path, &new));
        assert_eq!(
            names(dir.path()),
            ["local.toml.lock", "local.toml.pairing-open"],
            "written whole, with nothing left beside it"
        );
    }

    /// Pairing is opened for one config, not for every config in the folder.
    #[test]
    fn pairing_is_opened_for_one_config_and_not_for_its_neighbours() {
        let dir = TempDir::new("config-neighbours");
        let (desktop, laptop) = (dir.join("desktop.toml"), dir.join("laptop.toml"));
        open_pairing(&desktop, 5).unwrap();
        assert!(pairing_is_open(&desktop, 5));
        assert!(
            !pairing_is_open(&laptop, 5),
            "the neighbour's pairing opened too"
        );
        assert!(dir.join("desktop.toml.pairing-open").is_file());

        let window = open_pairing(&laptop, 5).unwrap();
        assert!(!remove_token(&desktop).unwrap().had_token);
        assert!(
            window_exists(&laptop, &window),
            "unpair closed the neighbour's"
        );
    }

    /// A pairing file that cannot be removed is not reported as closed.
    /// A folder with something in it stands in for a file that another
    /// program holds: neither can be removed.
    #[test]
    fn a_pairing_that_cannot_be_closed_is_an_error_and_not_a_success() {
        let dir = TempDir::new("config-stuck");
        let path = dir.join("local.toml");
        store_token(&path, &token(TOKEN)).unwrap();
        let stuck = dir.join("local.toml.pairing-open");
        fs::create_dir(&stuck).unwrap();
        fs::write(stuck.join("held"), "").unwrap();

        let failed = remove_token(&path).unwrap_err().to_string();
        for part in [
            "the token was removed",
            "pairing may still be open",
            "pairing-open",
        ] {
            assert!(failed.contains(part), "{failed:?} lacks {part:?}");
        }
        assert_eq!(
            token_at(&path).unwrap(),
            None,
            "the token goes all the same"
        );
        let failed = remove_token(&path).unwrap_err().to_string();
        assert!(failed.starts_with("pairing may still be open"), "{failed}");

        // Nothing to remove is not a failure.
        fs::remove_dir_all(&stuck).unwrap();
        let did = remove_token(&path).unwrap();
        assert!(!did.had_token && !did.closed_pairing);
        open_pairing(&path, 5).unwrap();
        let did = remove_token(&path).unwrap();
        assert!(!did.had_token && did.closed_pairing);
    }

    /// The same where a pairing file can be read and not removed: Windows,
    /// with the file held open by another program. Nothing is stored and
    /// nothing is reported as done.
    #[cfg(windows)]
    #[test]
    fn a_token_is_not_kept_and_a_decline_not_done_while_the_pairing_cannot_be_closed() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = TempDir::new("config-held");
        let path = dir.join("local.toml");
        let window = open_pairing(&path, 5).unwrap();
        // Shared for reading only: it can be read, and not deleted.
        let held = fs::File::options()
            .read(true)
            .share_mode(1)
            .open(dir.join("local.toml.pairing-open"))
            .unwrap();

        let kept = keep_token(&path, &token(TOKEN), &window, soon());
        assert!(matches!(kept, Err(KeepError::Failed(_))), "{kept:?}");
        assert_eq!(
            token_at(&path).unwrap(),
            None,
            "stored in a pairing left open"
        );
        assert!(close_window(&path, &window).is_err());
        assert!(window_exists(&path, &window));

        drop(held);
        assert!(close_window(&path, &window).is_ok());
        assert!(!window_exists(&path, &window));
    }

    /// The same token proved twice is stored once, and both are told yes.
    #[test]
    fn keeping_the_token_that_is_stored_already_is_success() {
        let dir = TempDir::new("config-twice");
        let path = dir.join("local.toml");
        let window = open_pairing(&path, 5).unwrap();
        assert!(keep_token(&path, &token(TOKEN), &window, soon()).is_ok());
        // The pairing is closed by now, and that is not what is asked first.
        assert!(!window_exists(&path, &window));
        assert!(keep_token(&path, &token(TOKEN), &window, soon()).is_ok());
        let other = token(&TOKEN.replace('0', "f"));
        let kept = keep_token(&path, &other, &window, soon());
        assert!(matches!(kept, Err(KeepError::AlreadyPaired)), "{kept:?}");
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));
    }

    /// A pairing file that is there and cannot be read is an error, not a
    /// closed pairing. A folder under its name stands in for such a file.
    #[test]
    fn a_pairing_file_that_cannot_be_read_is_not_a_closed_pairing() {
        let dir = TempDir::new("config-unreadable");
        let path = dir.join("local.toml");
        assert_eq!(opening(&path).unwrap(), None, "no file: closed");
        fs::write(pairing_file(&path), "not a pairing").unwrap();
        assert_eq!(opening(&path).unwrap(), None, "junk: closed");
        fs::remove_file(pairing_file(&path)).unwrap();

        fs::create_dir(pairing_file(&path)).unwrap();
        assert!(opening(&path).is_err());
        assert!(super::window_exists(&path, "abcd").is_err());
        let kept = keep_token(&path, &token(TOKEN), "abcd", soon());
        assert!(matches!(kept, Err(KeepError::Failed(_))), "{kept:?}");
        assert!(close_window(&path, "abcd").is_err());
    }

    /// A write that only gets its turn after the link has stopped waiting
    /// stores nothing: the device was told that pairing failed.
    #[test]
    fn a_token_is_not_kept_after_its_deadline() {
        let dir = TempDir::new("config-late");
        let path = dir.join("local.toml");
        let window = open_pairing(&path, 5).unwrap();
        let passed = std::time::Instant::now() - std::time::Duration::from_millis(1);
        let kept = keep_token(&path, &token(TOKEN), &window, passed);
        assert!(matches!(kept, Err(KeepError::NotWanted)), "{kept:?}");
        assert_eq!(token_at(&path).unwrap(), None);
        assert!(window_exists(&path, &window), "nothing was touched");
    }

    /// The agent's look at its store waits for a writer, so it never sees
    /// the moment between the pairing being closed and the token being written.
    #[test]
    fn a_read_of_the_store_waits_for_a_writer() {
        use crate::server::Store;
        let dir = TempDir::new("config-read-lock");
        let path = dir.join("local.toml");
        store_token(&path, &token(TOKEN)).unwrap();
        let store = ConfigFile::new(&path);

        let writer = Lock::take(&path).unwrap();
        let started = std::time::Instant::now();
        let (stored, open) = store.read();
        assert!(
            started.elapsed() >= super::LOCK_WAIT,
            "it read past a writer"
        );
        assert_eq!(stored.unwrap_err().kind(), std::io::ErrorKind::WouldBlock);
        assert!(open.is_err());
        drop(writer);

        // Readers do not wait for each other.
        let reader = Lock::shared(&path).unwrap();
        let started = std::time::Instant::now();
        let (stored, open) = store.read();
        assert!(started.elapsed() < super::LOCK_WAIT);
        assert_eq!(stored.unwrap(), Some(token(TOKEN)));
        assert_eq!(open.unwrap(), None);
        drop(reader);
    }

    /// Only a stored token is "already paired". Anything else that keeps
    /// pairing from being opened is told as what it is.
    #[test]
    fn only_a_stored_token_is_already_paired() {
        let dir = TempDir::new("config-open-error");
        // The config's folder is a file: nothing can be made in it.
        let in_the_way = dir.join("not-a-folder");
        fs::write(&in_the_way, "").unwrap();
        let refused = open_pairing(&in_the_way.join("local.toml"), 5).unwrap_err();
        assert!(matches!(refused, OpenError::Failed(_)), "{refused:?}");

        let path = dir.join("local.toml");
        store_token(&path, &token(TOKEN)).unwrap();
        let refused = open_pairing(&path, 5).unwrap_err();
        assert!(matches!(refused, OpenError::AlreadyPaired), "{refused:?}");
    }

    /// A write that stalls between its first look at the clock and the
    /// moment it would change something is refused when it goes on, and has
    /// changed nothing by then.
    #[test]
    fn a_write_that_stalls_before_it_changes_anything_is_too_late_when_it_resumes() {
        let dir = TempDir::new("config-stall");
        let path = dir.join("local.toml");
        let window = open_pairing(&path, 5).unwrap();
        // In time when it starts, late when it is about to write.
        let asked = std::cell::Cell::new(0);
        let too_late = || {
            asked.set(asked.get() + 1);
            asked.get() > 1
        };
        let kept = keep_token_unless(&path, &token(TOKEN), &window, too_late);
        assert!(matches!(kept, Err(KeepError::NotWanted)), "{kept:?}");
        assert_eq!(asked.get(), 2, "asked at the start and before the write");
        assert_eq!(token_at(&path).unwrap(), None);
        assert!(
            window_exists(&path, &window),
            "the pairing was closed all the same"
        );
    }

    /// A config the agent may read and not write beside: the lock file cannot
    /// be opened for writing. A paired device is still served from it, and
    /// the log says once which file is in the way.
    #[test]
    fn a_config_whose_lock_cannot_be_opened_is_still_read_and_the_log_names_the_lock() {
        use crate::server::Store;
        let dir = TempDir::new("config-read-only");
        let path = dir.join("local.toml");
        store_token(&path, &token(TOKEN)).unwrap();
        let lock = dir.join("local.toml.lock");
        let mut closed = fs::metadata(&lock).unwrap().permissions();
        closed.set_readonly(true);
        fs::set_permissions(&lock, closed).unwrap();

        let lines = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let keep = std::sync::Arc::clone(&lines);
        let log: crate::server::Log =
            std::sync::Arc::new(move |line: &str| keep.lock().unwrap().push(line.to_string()));
        let store = ConfigFile::logging(&path, log);
        for _ in 0..3 {
            let (stored, open) = store.read();
            assert_eq!(stored.unwrap(), Some(token(TOKEN)));
            assert_eq!(open.unwrap(), None);
        }
        let lines = lines.lock().unwrap().clone();
        assert_eq!(lines.len(), 1, "{lines:?}");
        assert!(lines[0].contains("local.toml.lock"), "{lines:?}");
        assert!(lines[0].contains("without its lock"), "{lines:?}");

        // A writer cannot go on without the lock, and says which file it is.
        let failed = remove_token(&path).unwrap_err().to_string();
        assert!(failed.contains("local.toml.lock"), "{failed}");
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));

        // So that the folder can be cleaned up afterwards.
        let mut open = fs::metadata(&lock).unwrap().permissions();
        #[allow(clippy::permissions_set_readonly_false)]
        open.set_readonly(false);
        fs::set_permissions(&lock, open).unwrap();
    }

    /// Where nothing can be written, the lock cannot be had: no permission,
    /// or a volume that is read-only as a whole. Anything else is a failure.
    #[test]
    fn a_folder_or_a_volume_that_cannot_be_written_is_read_without_the_lock() {
        use std::io::ErrorKind;
        assert!(super::cannot_write_here(ErrorKind::PermissionDenied));
        assert!(super::cannot_write_here(ErrorKind::ReadOnlyFilesystem));
        for other in [ErrorKind::WouldBlock, ErrorKind::NotFound, ErrorKind::Other] {
            assert!(!super::cannot_write_here(other), "{other:?}");
        }
    }
}
