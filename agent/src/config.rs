//! The agent's part of the local config: the `[agent]` table of a TOML file
//! that is never committed. Other tables in that file belong to other modules
//! and are left exactly as they are, comments included.

use crate::server::{parse_listen, Store};
use sidething_protocol::{Source, Token};
use std::fs::{self, File};
use std::io::{self, Write};
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use toml_edit::{value, DocumentMut, Item, Table};

/// How long pairing stays open after the person at the PC opens it.
pub const PAIRING_OPEN_MS: u64 = 120_000;

/// The file next to the config that says pairing is open. It holds the time
/// it was opened, in Unix milliseconds.
const PAIRING_FILE: &str = "pairing-open";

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

/// Replace the config with `text`. It goes to a file next to it first, is
/// flushed to the disk, and is then moved over the old one, so a crash or a
/// power cut part way leaves the old config whole.
fn replace(path: &Path, text: &str) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    let mut beside = path.as_os_str().to_os_string();
    beside.push(".new");
    let beside = PathBuf::from(beside);
    let written = File::create(&beside).and_then(|mut file| {
        file.write_all(text.as_bytes())?;
        file.sync_all()
    });
    let moved = written.and_then(|()| fs::rename(&beside, path));
    if moved.is_err() {
        // It may hold the token, so it does not stay behind.
        let _ = fs::remove_file(&beside);
    }
    moved
}

/// Put the token in the file, making the file and its folder when there is none.
pub fn store_token(path: &Path, token: &Token) -> io::Result<()> {
    let after = with_token(&text_at(path)?, token).map_err(invalid)?;
    replace(path, &after)
}

/// Take the token out of the file. False when there was none to take.
pub fn remove_token(path: &Path) -> io::Result<bool> {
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

/// Open pairing: what `side-agent-setup pair` does. The file sits next to the
/// config, where only this person's programs can write, and the running agent
/// looks for it when a device with no token says hello.
pub fn open_pairing(config: &Path, now_ms: u64) -> io::Result<()> {
    if let Some(folder) = config.parent() {
        fs::create_dir_all(folder)?;
    }
    fs::write(pairing_file(config), now_ms.to_string())
}

/// Whether pairing was opened no more than [`PAIRING_OPEN_MS`] ago. A time in
/// the future is not believed, so a bad file cannot hold pairing open.
pub fn pairing_is_open(config: &Path, now_ms: u64) -> bool {
    let opened = fs::read_to_string(pairing_file(config))
        .ok()
        .and_then(|text| text.trim().parse::<u64>().ok());
    opened.is_some_and(|opened| opened <= now_ms && now_ms - opened <= PAIRING_OPEN_MS)
}

pub fn close_pairing(config: &Path) {
    let _ = fs::remove_file(pairing_file(config));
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

    fn keep(&self, token: &Token) -> io::Result<()> {
        store_token(&self.0, token)
    }

    fn pairing_open(&self, now_ms: u64) -> bool {
        pairing_is_open(&self.0, now_ms)
    }

    fn close_pairing(&self) {
        close_pairing(&self.0);
    }
}

#[cfg(test)]
mod tests {
    use super::{
        close_pairing, in_git_work_tree, load, open_pairing, pairing_is_open, parse, remove_token,
        store_token, token_at, with_token, AgentConfig, PAIRING_OPEN_MS,
    };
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

        open_pairing(&config, opened).unwrap();
        assert!(dir.join("side-agent").join("pairing-open").is_file());
        assert!(pairing_is_open(&config, opened));
        assert!(pairing_is_open(&config, opened + PAIRING_OPEN_MS));
        assert!(!pairing_is_open(&config, opened + PAIRING_OPEN_MS + 1));
        assert!(
            !pairing_is_open(&config, opened - 1),
            "opened in the future"
        );
        assert_eq!(PAIRING_OPEN_MS, 120_000);

        close_pairing(&config);
        assert!(!pairing_is_open(&config, opened));
        close_pairing(&config); // Closing what is closed is fine.

        for junk in ["", "soon", "-5", "1e99", "18446744073709551616"] {
            fs::write(dir.join("side-agent").join("pairing-open"), junk).unwrap();
            assert!(!pairing_is_open(&config, opened), "{junk:?}");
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
}
