//! The agent's part of the local config: the `[agent]` table of a TOML file
//! that is never committed. Other tables in that file belong to other modules
//! and are left exactly as they are, comments included.

use crate::server::{parse_listen, KeepError, Store};
use sidething_protocol::{Source, Token};
use std::fs::{self, File};
use std::io::{self, Write};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use toml_edit::{value, DocumentMut, Item, Table};

/// How long pairing stays open after the person at the PC opens it.
pub const PAIRING_OPEN_MS: u64 = 120_000;

/// The file next to the config that says pairing is open. It holds the time
/// it was opened, in Unix milliseconds, and a random id for this opening.
const PAIRING_FILE: &str = "pairing-open";

/// How long a writer waits for another writer's lock, and how old a lock
/// must be before it is taken for one a crash left behind.
const LOCK_WAIT: Duration = Duration::from_secs(2);
const LOCK_STALE: Duration = Duration::from_secs(30);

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

/// One writer at a time: `unpair` in one program and the agent keeping a new
/// token in another must not lose each other's change. The lock is a file
/// next to the config that only its maker removes.
struct Lock(PathBuf);

impl Lock {
    fn take(config: &Path) -> io::Result<Lock> {
        if let Some(folder) = config.parent() {
            fs::create_dir_all(folder)?;
        }
        let path = beside(config, ".lock");
        let mut waited = Duration::ZERO;
        loop {
            match File::create_new(&path) {
                Ok(_) => {
                    Lock::sweep(config);
                    return Ok(Lock(path));
                }
                Err(error) if error.kind() != io::ErrorKind::AlreadyExists => return Err(error),
                Err(_) => {}
            }
            // A lock dated in the future was not made by a writer that is at
            // work now, so it counts as left behind too.
            let stale = fs::metadata(&path)
                .and_then(|lock| lock.modified())
                .is_ok_and(|made| made.elapsed().map_or(true, |age| age > LOCK_STALE));
            if stale && fs::remove_file(&path).is_ok() {
                continue;
            }
            // Also when a stale lock could not be removed: wait, and give up
            // in the end, instead of trying again without a pause.
            if waited >= LOCK_WAIT {
                let problem = "another program is changing the config";
                return Err(io::Error::new(io::ErrorKind::WouldBlock, problem));
            }
            let step = Duration::from_millis(20);
            std::thread::sleep(step);
            waited += step;
        }
    }

    /// Remove what a writer that crashed half way left next to the config:
    /// `.new.` files older than a minute. They may hold a token.
    fn sweep(config: &Path) {
        let Some(name) = config.file_name().and_then(|name| name.to_str()) else {
            return;
        };
        let left_behind = format!("{name}.new.");
        let folder = config.parent().unwrap_or(Path::new("."));
        for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
            let is_ours = entry
                .file_name()
                .to_str()
                .is_some_and(|file| file.starts_with(&left_behind));
            let made = entry.metadata().and_then(|file| file.modified());
            let is_old = made.is_ok_and(|made| {
                made.elapsed()
                    .is_ok_and(|age| age > Duration::from_secs(60))
            });
            if is_ours && is_old {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
}

impl Drop for Lock {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// `config` with `ending` added to its name.
fn beside(config: &Path, ending: &str) -> PathBuf {
    let mut name = config.as_os_str().to_os_string();
    name.push(ending);
    PathBuf::from(name)
}

/// Replace the config with `text`. It goes to a file next to it first, under
/// a name no other writer uses, is flushed to the disk, and is then moved
/// over the old one, so a crash or a power cut part way leaves the old config
/// whole.
fn replace(path: &Path, text: &str) -> io::Result<()> {
    static COUNT: AtomicU64 = AtomicU64::new(0);
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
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

/// Put the token in the file, making the file and its folder when there is none.
pub fn store_token(path: &Path, token: &Token) -> io::Result<()> {
    let _lock = Lock::take(path)?;
    let after = with_token(&text_at(path)?, token).map_err(invalid)?;
    replace(path, &after)
}

/// What the agent does when a device has proved a new token: store it, but
/// only if the pairing it was offered in is still the open one and no token
/// is there, and close that pairing. All of it under the lock, so an `unpair`
/// that ran first wins and one that runs after finds the token to remove.
pub fn keep_token(path: &Path, token: &Token, window: &str) -> Result<(), KeepError> {
    let _lock = Lock::take(path).map_err(KeepError::Failed)?;
    if !window_exists(path, window) {
        return Err(KeepError::WindowClosed);
    }
    let before = text_at(path).map_err(KeepError::Failed)?;
    let failed = |problem: String| KeepError::Failed(invalid(problem));
    if parse(&before).map_err(failed)?.token.is_some() {
        return Err(KeepError::AlreadyPaired);
    }
    let after = with_token(&before, token).map_err(failed)?;
    replace(path, &after).map_err(KeepError::Failed)?;
    close_pairing(path);
    Ok(())
}

/// Take the token out of the file and close pairing, which also takes back an
/// offer that is out. False when there was no token to take.
pub fn remove_token(path: &Path) -> io::Result<bool> {
    let _lock = Lock::take(path)?;
    close_pairing(path);
    let (after, had) = without_token(&text_at(path)?).map_err(invalid)?;
    if had {
        replace(path, &after)?;
    }
    Ok(had)
}

/// The token in the file, or none when the file or the line is not there.
pub fn token_at(path: &Path) -> io::Result<Option<Token>> {
    Ok(parse(&text_at(path)?).map_err(invalid)?.token)
}

fn pairing_file(config: &Path) -> PathBuf {
    config.with_file_name(PAIRING_FILE)
}

/// Open pairing: what `side-agent-setup pair` does. The running agent looks
/// for the file when a device with no token says hello. Returns the id of
/// this opening, which is new every time.
///
/// Nothing here checks who may write the file. Under `%LOCALAPPDATA%`, the
/// default, Windows lets only this person's programs do so. A config named by
/// `SIDETHING_CONFIG` is only as closed as the folder it is put in.
pub fn open_pairing(config: &Path, now_ms: u64) -> io::Result<String> {
    if let Some(folder) = config.parent() {
        fs::create_dir_all(folder)?;
    }
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
    let id: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    fs::write(pairing_file(config), format!("{now_ms} {id}"))?;
    Ok(id)
}

/// The time and the id in the pairing file.
fn opening(config: &Path) -> Option<(u64, String)> {
    let text = fs::read_to_string(pairing_file(config)).ok()?;
    let (opened, id) = text.trim().split_once(' ')?;
    let id_is_hex = !id.is_empty() && id.bytes().all(|byte| byte.is_ascii_hexdigit());
    let opened = opened.parse().ok()?;
    id_is_hex.then(|| (opened, id.to_string()))
}

/// The id of the pairing that was opened no more than [`PAIRING_OPEN_MS`] ago.
/// A time in the future is not believed, so a bad file cannot hold pairing open.
pub fn pairing_window(config: &Path, now_ms: u64) -> Option<String> {
    let (opened, id) = opening(config)?;
    (opened <= now_ms && now_ms - opened <= PAIRING_OPEN_MS).then_some(id)
}

pub fn pairing_is_open(config: &Path, now_ms: u64) -> bool {
    pairing_window(config, now_ms).is_some()
}

/// Whether the pairing with this id is still there, whatever its age: it was
/// fresh when the offer was made, and a slow press must not undo it. `unpair`
/// and a new `pair` both make this false.
pub fn window_exists(config: &Path, window: &str) -> bool {
    opening(config).is_some_and(|(_, id)| id == window)
}

pub fn close_pairing(config: &Path) {
    let _ = fs::remove_file(pairing_file(config));
}

/// Close the pairing with this id, and leave a newer one alone. Under the
/// lock, so the look and the removal cannot have a new `pair` between them.
pub fn close_window(config: &Path, window: &str) {
    let Ok(_lock) = Lock::take(config) else {
        return;
    };
    if window_exists(config, window) {
        close_pairing(config);
    }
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

/// The agent's store: the config file it was started from.
pub struct ConfigFile(PathBuf);

impl ConfigFile {
    pub fn new(path: impl Into<PathBuf>) -> ConfigFile {
        ConfigFile(path.into())
    }
}

impl Store for ConfigFile {
    fn token(&self) -> io::Result<Option<Token>> {
        token_at(&self.0)
    }

    fn keep(&self, token: &Token, window: &str) -> Result<(), KeepError> {
        keep_token(&self.0, token, window)
    }

    fn pairing_window(&self, now_ms: u64) -> Option<String> {
        pairing_window(&self.0, now_ms)
    }

    fn window_exists(&self, window: &str) -> bool {
        window_exists(&self.0, window)
    }

    fn close_pairing(&self, window: &str) {
        close_window(&self.0, window);
    }
}

#[cfg(test)]
mod tests {
    use super::{
        close_pairing, close_window, in_git_work_tree, keep_token, load, open_pairing,
        pairing_is_open, pairing_window, parse, remove_token, store_token, token_at, window_exists,
        with_token, AgentConfig, Lock, PAIRING_OPEN_MS,
    };
    use crate::server::KeepError;
    use crate::testutil::TempDir;
    use sidething_protocol::Token;
    use std::fs;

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
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 1);
    }

    #[test]
    fn a_config_that_cannot_be_read_as_toml_is_left_alone() {
        let dir = TempDir::new("config-broken");
        let path = dir.join("local.toml");
        fs::write(&path, "[agent\n").unwrap();
        assert!(store_token(&path, &token(TOKEN)).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "[agent\n");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn taking_the_token_out_unpairs_and_keeps_every_other_line() {
        let dir = TempDir::new("config-unpair");
        let path = dir.join("local.toml");
        assert!(!remove_token(&path).unwrap(), "no file, no token");
        assert!(!path.exists(), "and no file is made for it");

        let without =
            "[agent]\nlisten = \"127.0.0.1:7420\" # usb\n\n[device]\nwake_word = \"side\"\n";
        fs::write(&path, without).unwrap();
        assert!(!remove_token(&path).unwrap());
        store_token(&path, &token(TOKEN)).unwrap();
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));

        assert!(remove_token(&path).unwrap());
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
        assert!(dir.join("side-agent").join("pairing-open").is_file());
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

        close_pairing(&config);
        assert!(!pairing_is_open(&config, opened));
        assert!(!window_exists(&config, &again));
        close_pairing(&config); // Closing what is closed is fine.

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
            fs::write(dir.join("side-agent").join("pairing-open"), junk).unwrap();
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

    /// Items 2 and 3: a token is kept only in the pairing it was offered in,
    /// and never over another.
    #[test]
    fn a_token_is_kept_only_in_its_own_pairing_and_never_over_another() {
        let dir = TempDir::new("config-keep");
        let path = dir.join("local.toml");
        let other = token(&TOKEN.replace('0', "f"));
        let closed = |kept| matches!(kept, Err(KeepError::WindowClosed));

        // Nobody opened pairing.
        assert!(closed(keep_token(&path, &token(TOKEN), "abcd")));
        // `unpair` ran between the offer and the proof.
        let window = open_pairing(&path, 5).unwrap();
        remove_token(&path).unwrap();
        assert!(closed(keep_token(&path, &token(TOKEN), &window)));
        // `pair` ran again: the old offer is not this pairing's.
        let old = open_pairing(&path, 5).unwrap();
        let new = open_pairing(&path, 6).unwrap();
        assert!(closed(keep_token(&path, &token(TOKEN), &old)));
        assert_eq!(token_at(&path).unwrap(), None);

        // The open pairing keeps its token, however old it has become, and is closed by it.
        assert!(keep_token(&path, &token(TOKEN), &new).is_ok());
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));
        assert!(!window_exists(&path, &new));

        // A second device in a pairing opened by hand does not replace the first.
        let window = open_pairing(&path, 7).unwrap();
        let kept = keep_token(&path, &other, &window);
        assert!(matches!(kept, Err(KeepError::AlreadyPaired)), "{kept:?}");
        assert_eq!(token_at(&path).unwrap(), Some(token(TOKEN)));
    }

    /// Item 8: two writers take turns, and neither leaves a file behind.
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
        let left: Vec<_> = fs::read_dir(dir.path())
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert_eq!(left, ["local.toml"], "no lock and no half-written file");
    }

    /// L1: closing a pairing by its id leaves a newer one alone.
    #[test]
    fn a_pairing_is_closed_by_its_id_and_a_newer_one_is_left_open() {
        let dir = TempDir::new("config-close");
        let path = dir.join("local.toml");
        let old = open_pairing(&path, 5).unwrap();
        let new = open_pairing(&path, 6).unwrap();
        close_window(&path, &old);
        assert!(window_exists(&path, &new), "the newer pairing was closed");
        close_window(&path, &new);
        assert!(!pairing_is_open(&path, 6));
        close_window(&path, &new); // Nothing left to close.
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0, "no lock left");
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

    /// L2: a lock a crash left behind is taken over, also one dated in the future.
    #[test]
    fn a_lock_left_behind_is_taken_over_and_old_half_written_files_are_removed() {
        let dir = TempDir::new("config-stale");
        let path = dir.join("local.toml");
        let lock = dir.join("local.toml.lock");
        for age in [-60, 3600] {
            fs::write(&lock, "").unwrap();
            dated(&lock, age);
            let started = std::time::Instant::now();
            store_token(&path, &token(TOKEN)).unwrap();
            assert!(
                started.elapsed() < super::LOCK_WAIT,
                "it waited on a dead lock"
            );
            assert!(!lock.exists());
        }

        // A stale lock that cannot be removed is waited on and given up, not
        // tried again and again without a pause. Windows refuses to delete a
        // file somebody holds open without sharing that.
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            fs::write(&lock, "").unwrap();
            dated(&lock, -60);
            let held = fs::File::options()
                .read(true)
                .share_mode(1)
                .open(&lock)
                .unwrap();
            let started = std::time::Instant::now();
            let blocked = remove_token(&path).unwrap_err();
            assert_eq!(blocked.kind(), std::io::ErrorKind::WouldBlock);
            assert!(started.elapsed() >= super::LOCK_WAIT);
            drop(held);
            fs::remove_file(&lock).unwrap();
        }

        // L8: what a crashed writer left next to the config goes with the next write.
        let old = dir.join("local.toml.new.1.1");
        let fresh = dir.join("local.toml.new.1.2");
        let other = dir.join("notes.toml.new.1.1");
        for file in [&old, &fresh, &other] {
            fs::write(file, "token").unwrap();
        }
        dated(&old, -120);
        dated(&other, -120);
        assert!(remove_token(&path).unwrap());
        assert!(!old.exists(), "an old half-written config was left");
        assert!(fresh.exists(), "a write that may be under way was removed");
        assert!(
            other.exists(),
            "a file that is not the config's was removed"
        );
    }
}
