//! The config file: the blocks the Pomodoro runs, and the agents to connect to.
//! Only `pomodoro.blocks`, `device.set_clock` and the `name`, `host` and `port`
//! of each `[[rigs]]` are read; the rest of the file belongs to later tickets and is ignored. A
//! block is `{ phase, minutes }`, as in `config/example.toml`.
//!
//! When no file is named, the blocks come from the copy of
//! `config/example.toml` built into the binary, so the fallback does not depend
//! on the folder the core is started from.

use std::fmt;
use std::fs;
use std::net::{IpAddr, SocketAddr};
use std::path::{Path, PathBuf};

use serde::Deserialize;

use sidething_protocol::Source;

use crate::note;
use crate::pomodoro::{Block, BlockPhase};

/// The longest block the device accepts. A day is longer than any working block,
/// so anything above it is a missing digit or a wrong unit, and a timer that
/// would not end in a day is not worth showing.
pub const MAX_BLOCK_MINUTES: u64 = 24 * 60;

/// `config/example.toml` as it was when this binary was built.
const EXAMPLE: &str = include_str!("../../../config/example.toml");

/// What [`Config::example`] calls its source in an error or the log.
pub const EXAMPLE_NAME: &str = "config/example.toml (built in)";

#[derive(Debug, Deserialize)]
struct Raw {
    #[serde(default)]
    pomodoro: RawPomodoro,
    #[serde(default)]
    rigs: Vec<RawRig>,
    #[serde(default)]
    device: RawDevice,
}

#[derive(Debug, Default, Deserialize)]
struct RawDevice {
    #[serde(default)]
    set_clock: bool,
}

/// A rig without a `port` is one the core does not connect to.
#[derive(Debug, Deserialize)]
struct RawRig {
    name: Option<String>,
    host: Option<String>,
    port: Option<u16>,
}

#[derive(Debug, Default, Deserialize)]
struct RawPomodoro {
    #[serde(default)]
    blocks: Vec<RawBlock>,
}

#[derive(Debug, Deserialize)]
struct RawBlock {
    phase: BlockPhase,
    minutes: u64,
}

/// Why the config cannot be used. Every arm says which file, so the log names
/// what to go and fix.
#[derive(Debug)]
pub enum ConfigError {
    /// The file could not be read.
    Read(PathBuf, std::io::Error),
    /// The file is not the config format.
    Parse(PathBuf, toml::de::Error),
    /// The file is fine but has no blocks to run.
    NoBlocks(PathBuf),
    /// A block says something impossible. `detail` is the sentence for the log.
    Block(PathBuf, String),
    /// A rig with a `port` cannot be connected to. `detail` says why.
    Rig(PathBuf, String),
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Read(path, error) => write!(f, "cannot read {}: {error}", path.display()),
            Self::Parse(path, error) => write!(f, "cannot read {}: {error}", path.display()),
            Self::NoBlocks(path) => write!(f, "{} has no pomodoro blocks", path.display()),
            Self::Block(path, detail) | Self::Rig(path, detail) => {
                write!(f, "{}: {detail}", path.display())
            }
        }
    }
}

impl std::error::Error for ConfigError {}

/// The part of the config this build uses.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Config {
    /// The blocks of the day, in order. Never empty.
    pub pomodoro: Vec<Block>,
    /// The agents to connect to. No two have the same name or address.
    pub rigs: Vec<Rig>,
    /// Whether to set the system's clock from a trusted agent.
    pub set_clock: bool,
}

/// An agent to connect to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rig {
    /// What the UI and the token file call it: `a` to `z`, `0` to `9` and `-`.
    pub name: String,
    /// Where it listens.
    pub agent: SocketAddr,
}

/// Whether `name` can be the `<rig>` of `agent:<rig>`.
pub(crate) fn is_rig_name(name: &str) -> bool {
    Source::parse(&format!("agent:{name}")).is_ok()
}

/// The rigs that have a `port`. One whose host is still a placeholder of
/// `config/example.toml` is left out, so that a copy of it works as it is.
fn rigs(raw: &[RawRig]) -> Result<Vec<Rig>, String> {
    let mut rigs: Vec<Rig> = Vec::new();
    for (position, rig) in raw.iter().enumerate() {
        let Some(port) = rig.port else { continue };
        let number = position + 1;
        let name = rig.name.as_deref().unwrap_or_default();
        if !is_rig_name(name) {
            return Err(format!("rig {number} needs a name of a to z, 0 to 9 and -"));
        }
        if rigs.iter().any(|other| other.name == name) {
            return Err(format!("rig {number} has the name of another: {name}"));
        }
        let host = rig.host.as_deref().unwrap_or_default();
        if host.starts_with('<') {
            note!("rig {name}: its host is not filled in, so the core does not connect to it");
            continue;
        }
        // The core never looks a name up: that could take longer than it waits.
        let host: IpAddr = host
            .parse()
            .map_err(|_| format!("rig {name} has a port, so its host must be an IP address"))?;
        if port == 0 {
            return Err(format!("rig {name} needs a port from 1 to 65535"));
        }
        let agent = SocketAddr::new(host.to_canonical(), port);
        if let Some(other) = rigs.iter().find(|other| other.agent == agent) {
            return Err(format!(
                "rig {name} has the host and port of another: {}",
                other.name
            ));
        }
        rigs.push(Rig {
            name: name.to_owned(),
            agent,
        });
    }
    Ok(rigs)
}

impl Config {
    /// Read and check the file at `path`.
    pub fn load(path: &Path) -> Result<Self, ConfigError> {
        let text =
            fs::read_to_string(path).map_err(|error| ConfigError::Read(path.into(), error))?;
        Self::parse(&text, path)
    }

    /// The fallback: the example config built into the binary.
    pub fn example() -> Result<Self, ConfigError> {
        Self::parse(EXAMPLE, Path::new(EXAMPLE_NAME))
    }

    /// Check config text. `path` only names the source in an error.
    fn parse(text: &str, path: &Path) -> Result<Self, ConfigError> {
        let raw: Raw =
            toml::from_str(text).map_err(|error| ConfigError::Parse(path.into(), error))?;
        if raw.pomodoro.blocks.is_empty() {
            return Err(ConfigError::NoBlocks(path.into()));
        }
        let mut pomodoro = Vec::with_capacity(raw.pomodoro.blocks.len());
        for (position, block) in raw.pomodoro.blocks.iter().enumerate() {
            if block.minutes == 0 || block.minutes > MAX_BLOCK_MINUTES {
                return Err(ConfigError::Block(
                    path.into(),
                    format!(
                        "pomodoro block {} is {} minutes; write a number from 1 to {MAX_BLOCK_MINUTES}",
                        position + 1,
                        block.minutes
                    ),
                ));
            }
            pomodoro.push(Block {
                phase: block.phase,
                minutes: block.minutes,
            });
        }
        let rigs = rigs(&raw.rigs).map_err(|detail| ConfigError::Rig(path.into(), detail))?;
        Ok(Self {
            pomodoro,
            rigs,
            set_clock: raw.device.set_clock,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Each test writes its own file: the point is what the loader does with the
    /// bytes on disk, and a fake path would not prove that.
    fn temp(name: &str, text: &str) -> PathBuf {
        let dir = std::env::temp_dir().join("sidething-core-config-tests");
        fs::create_dir_all(&dir).expect("the temp dir");
        let path = dir.join(name);
        fs::write(&path, text).expect("the config file");
        path
    }

    const THREE: &str = r#"
[device]
name = "car thing"

[[rigs]]
id = "desk"

[pomodoro]

[[pomodoro.blocks]]
phase = "work"
minutes = 50

[[pomodoro.blocks]]
phase = "break"
minutes = 10

[[pomodoro.blocks]]
phase = "work"
minutes = 50
"#;

    #[test]
    fn it_takes_the_blocks_and_ignores_the_rest() {
        let config = Config::load(&temp("three.toml", THREE)).expect("the config");
        assert_eq!(
            config.pomodoro,
            vec![
                Block {
                    phase: BlockPhase::Work,
                    minutes: 50
                },
                Block {
                    phase: BlockPhase::Break,
                    minutes: 10
                },
                Block {
                    phase: BlockPhase::Work,
                    minutes: 50
                },
            ]
        );
    }

    #[test]
    fn the_example_config_in_the_repo_loads() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../config/example.toml");
        let config = Config::load(&path)
            .unwrap_or_else(|error| panic!("{} should load: {error}", path.display()));
        assert_eq!(config.pomodoro.len(), 3, "work, break, work");
        assert_eq!(config.pomodoro[0].minutes, 50);
        assert_eq!(config.pomodoro[1].phase, BlockPhase::Break);
    }

    #[test]
    fn the_built_in_example_is_the_one_in_the_repo() {
        let built_in = Config::example().expect("the built-in example");
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../config/example.toml");
        assert_eq!(built_in, Config::load(&path).expect("the file"));
    }

    #[test]
    fn a_missing_file_says_which_one() {
        let path = std::env::temp_dir().join("sidething-does-not-exist-here.toml");
        let error = Config::load(&path).expect_err("nothing at that path");
        assert!(error
            .to_string()
            .contains("sidething-does-not-exist-here.toml"));
        assert!(matches!(error, ConfigError::Read(..)));
    }

    #[test]
    fn a_file_with_no_blocks_is_refused() {
        let error =
            Config::load(&temp("empty.toml", "[device]\nname = \"x\"\n")).expect_err("no blocks");
        assert!(matches!(error, ConfigError::NoBlocks(..)));
        assert!(error.to_string().contains("empty.toml"));
    }

    #[test]
    fn a_phase_that_is_not_work_or_break_is_refused() {
        let error = Config::load(&temp(
            "phase.toml",
            "[[pomodoro.blocks]]\nphase = \"work\"\nminutes = 25\n[[pomodoro.blocks]]\nphase = \"nap\"\nminutes = 5\n",
        ))
        .expect_err("nap is not a phase");
        assert!(matches!(error, ConfigError::Parse(..)), "{error:?}");
        let said = error.to_string();
        assert!(said.contains("phase.toml"), "{said}");
        assert!(said.contains("nap") && said.contains("break"), "{said}");
    }

    #[test]
    fn minutes_have_to_be_a_real_length_of_time() {
        for (name, text, wanted) in [
            (
                "zero.toml",
                "[[pomodoro.blocks]]\nphase = \"work\"\nminutes = 0\n",
                "0 minutes",
            ),
            (
                "long.toml",
                "[[pomodoro.blocks]]\nphase = \"work\"\nminutes = 99999\n",
                "99999 minutes",
            ),
        ] {
            let error = Config::load(&temp(name, text)).expect_err("not a usable length");
            assert!(error.to_string().contains(wanted), "{error}");
        }
    }

    const BLOCK: &str = "[[pomodoro.blocks]]\nphase = \"work\"\nminutes = 25\n";

    #[test]
    fn a_rig_with_a_port_is_an_agent_to_connect_to() {
        let text = format!(
            "{BLOCK}
             [[rigs]]\nname = \"desktop\"\nhost = \"192.0.2.7\"\nport = 7420
             [[rigs]]\nname = \"laptop\"\nhost = \"laptop.example\"
             [[rigs]]\nname = \"six\"\nhost = \"2001:db8::7\"\nport = 7421
             [[rigs]]\nname = \"new\"\nhost = \"<new-usb-ip>\"\nport = 7420\n"
        );
        let config = Config::load(&temp("rigs.toml", &text)).expect("the config");
        let found: Vec<(String, String)> = config
            .rigs
            .iter()
            .map(|rig| (rig.name.clone(), rig.agent.to_string()))
            .collect();
        let rig = |name: &str, agent: &str| (name.to_owned(), agent.to_owned());
        assert_eq!(
            found,
            [
                rig("desktop", "192.0.2.7:7420"),
                rig("six", "[2001:db8::7]:7421")
            ],
            "no port and a placeholder host are both no link"
        );
        assert_eq!(Config::example().expect("the example").rigs, []);
    }

    #[test]
    fn the_systems_clock_is_set_only_when_the_config_says_so() {
        assert!(!Config::example().expect("the example").set_clock);
        let none = Config::load(&temp("no-clock.toml", BLOCK)).expect("the config");
        assert!(!none.set_clock);
        let text = format!("[device]\nset_clock = true\n{BLOCK}");
        let config = Config::load(&temp("clock.toml", &text)).expect("the config");
        assert!(config.set_clock);
    }

    #[test]
    fn a_rig_that_cannot_be_connected_to_is_refused() {
        for (name, rig, wanted) in [
            (
                "rig-name.toml",
                "name = \"My PC\"\nhost = \"192.0.2.7\"\nport = 1",
                "needs a name",
            ),
            (
                "rig-host.toml",
                "name = \"a\"\nhost = \"pc.example\"\nport = 1",
                "IP address",
            ),
            (
                "rig-port.toml",
                "name = \"a\"\nhost = \"192.0.2.7\"\nport = 0",
                "1 to 65535",
            ),
            (
                "rig-twice.toml",
                "name = \"a\"\nhost = \"192.0.2.7\"\nport = 1\n[[rigs]]\nname = \"a\"\nport = 1",
                "name of another",
            ),
            (
                "rig-address.toml",
                "name = \"a\"\nhost = \"192.0.2.7\"\nport = 1\n[[rigs]]\nname = \"b\"\nhost = \"::ffff:192.0.2.7\"\nport = 1",
                "rig b has the host and port of another: a",
            ),
        ] {
            let text = format!("{BLOCK}[[rigs]]\n{rig}\n");
            let error = Config::load(&temp(name, &text)).expect_err("not usable");
            assert!(matches!(error, ConfigError::Rig(..)), "{error:?}");
            let said = error.to_string();
            assert!(said.contains(wanted) && said.contains(name), "{said}");
        }
    }

    #[test]
    fn a_file_that_is_not_toml_says_so() {
        let error = Config::load(&temp("junk.toml", "this is not toml {{{")).expect_err("junk");
        assert!(matches!(error, ConfigError::Parse(..)), "{error:?}");
        assert!(error.to_string().contains("junk.toml"));
    }
}
