//! The config file: the blocks the Pomodoro runs. Only `pomodoro.blocks` is
//! read; the rest of the file (rigs, engines, actions, buttons) belongs to later
//! tickets and is ignored. A block is `{ phase, minutes }`, as in
//! `config/example.toml`.
//!
//! When no file is named, the blocks come from the copy of
//! `config/example.toml` built into the binary, so the fallback does not depend
//! on the folder the core is started from.

use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Deserialize;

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
}

#[derive(Debug, Default, Deserialize)]
struct RawPomodoro {
    #[serde(default)]
    blocks: Vec<RawBlock>,
}

#[derive(Debug, Deserialize)]
struct RawBlock {
    phase: String,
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
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Read(path, error) => write!(f, "cannot read {}: {error}", path.display()),
            Self::Parse(path, error) => write!(f, "cannot read {}: {error}", path.display()),
            Self::NoBlocks(path) => write!(f, "{} has no pomodoro blocks", path.display()),
            Self::Block(path, detail) => write!(f, "{}: {detail}", path.display()),
        }
    }
}

impl std::error::Error for ConfigError {}

/// The part of the config this build uses.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Config {
    /// The blocks of the day, in order. Never empty.
    pub pomodoro: Vec<Block>,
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
            let phase = match block.phase.as_str() {
                "work" => BlockPhase::Work,
                "break" => BlockPhase::Break,
                other => {
                    return Err(ConfigError::Block(
                        path.into(),
                        format!(
                            "pomodoro block {} has phase \"{other}\"; write \"work\" or \"break\"",
                            position + 1
                        ),
                    ))
                }
            };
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
                phase,
                minutes: block.minutes,
            });
        }
        Ok(Self { pomodoro })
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
    fn a_phase_that_is_not_work_or_break_is_refused_by_number() {
        let error = Config::load(&temp(
            "phase.toml",
            "[[pomodoro.blocks]]\nphase = \"work\"\nminutes = 25\n[[pomodoro.blocks]]\nphase = \"nap\"\nminutes = 5\n",
        ))
        .expect_err("nap is not a phase");
        assert!(error.to_string().contains("block 2"), "{error}");
        assert!(error.to_string().contains("nap"));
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

    #[test]
    fn a_file_that_is_not_toml_says_so() {
        let error = Config::load(&temp("junk.toml", "this is not toml {{{")).expect_err("junk");
        assert!(matches!(error, ConfigError::Parse(..)), "{error:?}");
        assert!(error.to_string().contains("junk.toml"));
    }
}
