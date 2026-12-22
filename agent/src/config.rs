//! The agent's part of the local config: the `[agent]` table of a TOML file
//! that is never committed. Other tables in that file belong to other modules
//! and are left exactly as they are, comments included.

use crate::server::{parse_listen, TokenStore};
use sidething_protocol::{Source, Token};
use std::fs;
use std::io;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use toml_edit::{value, DocumentMut, Item, Table};

/// A token is 32 random bytes, written as hex.
pub const TOKEN_HEX_CHARS: usize = 64;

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
    let token = text_of("token")?;
    if token.is_some_and(|token| !is_token(token)) {
        // Said without the value, because this message goes to the log.
        return Err(format!(
            "`agent.token` is not the {TOKEN_HEX_CHARS} hex characters the agent writes when a \
             device pairs; delete that line to pair again"
        ));
    }
    Ok(AgentConfig {
        rig,
        listen,
        token: token.map(Token::new),
    })
}

/// Whether this is a token the agent could have made itself.
pub fn is_token(text: &str) -> bool {
    let hex = |byte: u8| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte);
    text.len() == TOKEN_HEX_CHARS && text.bytes().all(hex)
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

fn read(text: &str) -> Result<DocumentMut, String> {
    // The parser's own message quotes the line, which may be the token's.
    text.parse::<DocumentMut>()
        .map_err(|_| "this is not valid TOML".to_string())
}

/// Put the token in the file, making the file and its folder when there is
/// none. The new text goes to a file next to it first and is then moved over
/// the old one, so a crash part way leaves the old config whole.
pub fn store_token(path: &Path, token: &Token) -> io::Result<()> {
    let invalid = |problem: String| io::Error::new(io::ErrorKind::InvalidData, problem);
    let before = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == io::ErrorKind::NotFound => String::new(),
        Err(error) => return Err(error),
    };
    let after = with_token(&before, token).map_err(invalid)?;
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    let mut beside = path.as_os_str().to_os_string();
    beside.push(".new");
    let beside = PathBuf::from(beside);
    let moved = fs::write(&beside, after).and_then(|()| fs::rename(&beside, path));
    if moved.is_err() {
        // It holds the token, so it does not stay behind.
        let _ = fs::remove_file(&beside);
    }
    moved
}

/// Where a pairing token goes: the config file the agent was started from.
pub struct ConfigFile(PathBuf);

impl ConfigFile {
    pub fn new(path: impl Into<PathBuf>) -> ConfigFile {
        ConfigFile(path.into())
    }
}

impl TokenStore for ConfigFile {
    fn store(&self, token: &Token) -> io::Result<()> {
        store_token(&self.0, token)
    }
}

#[cfg(test)]
mod tests {
    use super::{is_token, load, parse, store_token, with_token, AgentConfig};
    use crate::testutil::TempDir;
    use sidething_protocol::Token;
    use std::fs;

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
        assert_eq!(config.token, Some(Token::new(TOKEN)));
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
    fn a_wildcard_listen_address_is_refused_when_the_config_is_read() {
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
    fn a_token_is_64_lowercase_hex_characters() {
        assert!(is_token(TOKEN));
        for text in ["", &TOKEN[1..], &TOKEN.to_uppercase(), &format!("{TOKEN}0")] {
            assert!(!is_token(text), "{text:?}");
        }
    }

    #[test]
    fn setting_the_token_keeps_every_other_line_as_it_was() {
        let before = "# my notes\n[device]\nwake_word = \"side\" # keep\n\n[agent]\n\
                      # the USB link\nlisten = \"127.0.0.1:7420\"\n\n[[rigs]]\nname = \"desktop\"\n";
        let after = with_token(before, &Token::new(TOKEN)).unwrap();
        let expected = before.replace(
            "listen = \"127.0.0.1:7420\"\n",
            &format!("listen = \"127.0.0.1:7420\"\ntoken = \"{TOKEN}\"\n"),
        );
        assert_eq!(after, expected);

        // Pairing again replaces the old token and adds no second line.
        let other = Token::new(TOKEN.replace('0', "f"));
        let again = with_token(&after, &other).unwrap();
        assert_eq!(parse(&again).unwrap().token, Some(other));
        assert_eq!(again.matches("token =").count(), 1);
        assert!(with_token("agent = 1\n", &Token::new(TOKEN)).is_err());
    }

    #[test]
    fn storing_writes_the_file_and_makes_it_when_there_is_none() {
        let dir = TempDir::new("config-store");
        let path = dir.join("side-agent").join("local.toml");
        assert!(load(&path).unwrap_err().contains("could not read"));

        store_token(&path, &Token::new(TOKEN)).unwrap();
        assert_eq!(load(&path).unwrap().token, Some(Token::new(TOKEN)));

        fs::write(&path, "[agent]\nlisten = \"127.0.0.1:7420\" # usb\n").unwrap();
        store_token(&path, &Token::new(TOKEN)).unwrap();
        let config = load(&path).unwrap();
        assert_eq!(config.token, Some(Token::new(TOKEN)));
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
        assert!(store_token(&path, &Token::new(TOKEN)).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "[agent\n");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}
