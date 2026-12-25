//! The file that holds the token of each paired agent, next to the config. The
//! rules for a stored and a pending token are in PROTOCOL.md, "Auth and
//! pairing". A token is never logged, and no error from here repeats a line of
//! the file.
//!
//! Everything here blocks on the disk, so the caller runs it off the runtime's
//! thread.

use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::fs::{self, OpenOptions};
use std::io::{self, Write as _};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};

use serde::Deserialize;

use sidething_protocol::Token;

use crate::config::is_rig_name;

/// What the core holds for one agent.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
pub struct Tokens {
    /// The token of the pairing that works.
    pub stored: Option<Token>,
    /// A token the person accepted and the agent has not settled yet.
    pub pending: Option<Token>,
}

type Rigs = BTreeMap<String, Tokens>;

/// Where the text of the token file is kept. A test puts a disk that fails or
/// hangs in its place.
pub trait Disk: Send + Sync + 'static {
    /// The whole text, or `None` when nothing was ever written.
    fn read(&self) -> io::Result<Option<String>>;
    /// Replace the text, whole or not at all.
    fn write(&self, text: &str) -> io::Result<()>;
}

/// The token file itself.
#[derive(Debug)]
pub struct TokenFile(PathBuf);

impl TokenFile {
    /// The file that belongs to `config`: its name with `.tokens` added.
    pub fn next_to(config: &Path) -> Self {
        Self::beside(config, ".tokens")
    }

    /// Another small file that belongs to `config`, read and written the same
    /// careful way: its name with `suffix` added.
    pub(crate) fn beside(config: &Path, suffix: &str) -> Self {
        Self(with_suffix(config, suffix))
    }
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

impl Disk for TokenFile {
    fn read(&self) -> io::Result<Option<String>> {
        match fs::read_to_string(&self.0) {
            Ok(text) => Ok(Some(text)),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error),
        }
    }

    /// Written to a file of its own, flushed, and moved over the old one, so a
    /// power cut leaves the old text or the new one. On Unix only the core's
    /// own user can read it.
    fn write(&self, text: &str) -> io::Result<()> {
        let half_written = with_suffix(&self.0, ".new");
        // One a crash left behind. `create_new` below needs it gone.
        let _ = fs::remove_file(&half_written);
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        let written = options.open(&half_written).and_then(|mut file| {
            file.write_all(text.as_bytes())?;
            file.sync_all()
        });
        let moved = written.and_then(|()| fs::rename(&half_written, &self.0));
        if moved.is_err() {
            let _ = fs::remove_file(&half_written);
        }
        moved?;
        // The new name is in the folder, and that has to reach the disk too.
        #[cfg(unix)]
        {
            let folder = match self.0.parent() {
                Some(folder) if !folder.as_os_str().is_empty() => folder,
                _ => Path::new("."),
            };
            fs::File::open(folder)?.sync_all()?;
        }
        Ok(())
    }
}

/// The tokens of every agent, read once and written whole. One call runs at a
/// time.
pub struct TokenStore {
    disk: Box<dyn Disk>,
    /// What the file held when it was last read or written. `None` until it
    /// has been read.
    rigs: Mutex<Option<Rigs>>,
}

impl TokenStore {
    /// A store on `disk`. Nothing is read yet.
    pub fn new(disk: impl Disk) -> Self {
        Self {
            disk: Box::new(disk),
            rigs: Mutex::new(None),
        }
    }

    /// What the core holds for `rig`: nothing when the file does not name it.
    pub fn read(&self, rig: &str) -> Result<Tokens, String> {
        let mut rigs = self.rigs.lock().unwrap_or_else(PoisonError::into_inner);
        let rigs = self.loaded(&mut rigs)?;
        Ok(rigs.get(rig).cloned().unwrap_or_default())
    }

    /// Hold `tokens` for `rig` from now on. This may get its turn late, behind
    /// a disk that hangs, so `wanted` is looked at when it does: once it is
    /// false nothing is written.
    pub fn write(&self, rig: &str, tokens: &Tokens, wanted: &AtomicBool) -> Result<(), String> {
        let mut rigs = self.rigs.lock().unwrap_or_else(PoisonError::into_inner);
        let rigs = self.loaded(&mut rigs)?;
        if !wanted.load(Ordering::SeqCst) {
            return Err("the write came too late and was not done".to_owned());
        }
        let mut next = rigs.clone();
        next.insert(rig.to_owned(), tokens.clone());
        let written = self.disk.write(&text_of(&next));
        written.map_err(|error| format!("cannot write the token file: {error}"))?;
        *rigs = next;
        Ok(())
    }

    fn loaded<'a>(&self, rigs: &'a mut Option<Rigs>) -> Result<&'a mut Rigs, String> {
        let read = match rigs.take() {
            Some(rigs) => rigs,
            None => {
                let text = self.disk.read();
                let text = text.map_err(|error| format!("cannot read the token file: {error}"))?;
                parse(&text.unwrap_or_default())?
            }
        };
        Ok(rigs.insert(read))
    }
}

fn parse(text: &str) -> Result<Rigs, String> {
    // Not the error's `Display`: that shows the line, and a token is on it.
    let rigs: Rigs = toml::from_str(text)
        .map_err(|error| format!("the token file is damaged: {}", error.message()))?;
    match rigs.keys().all(|rig| is_rig_name(rig)) {
        true => Ok(rigs),
        false => Err("the token file is damaged: it names something that is not a rig".to_owned()),
    }
}

/// The file. Names and tokens hold no character that TOML would need escaped.
fn text_of(rigs: &Rigs) -> String {
    let mut text =
        "# Written by the device core. These are secrets: do not share or commit them.\n\
                    # To unpair from a PC, stop the core and delete its part.\n"
            .to_owned();
    for (rig, tokens) in rigs {
        let _ = writeln!(text, "\n[{rig}]");
        for (name, token) in [("stored", &tokens.stored), ("pending", &tokens.pending)] {
            if let Some(token) = token {
                let _ = writeln!(text, "{name} = \"{}\"", token.expose());
            }
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    fn token(byte: u8) -> Token {
        Token::from_bytes(&[byte; 32])
    }

    /// An empty folder of this test's own.
    fn folder(name: &str) -> PathBuf {
        let name = format!("sidething-core-tokens-{name}-{}", std::process::id());
        let folder = std::env::temp_dir().join(name);
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).expect("the folder");
        folder
    }

    fn store(config: &Path) -> TokenStore {
        TokenStore::new(TokenFile::next_to(config))
    }

    static YES: AtomicBool = AtomicBool::new(true);

    #[test]
    fn what_is_written_is_read_back_by_the_next_start() {
        let folder = folder("round");
        let config = folder.join("local.toml");
        let desktop = Tokens {
            stored: Some(token(1)),
            pending: Some(token(2)),
        };
        let laptop = Tokens {
            stored: Some(token(3)),
            pending: None,
        };
        let first = store(&config);
        assert_eq!(first.read("desktop"), Ok(Tokens::default()), "no file yet");
        first.write("desktop", &desktop, &YES).expect("written");
        first.write("laptop-2", &laptop, &YES).expect("written");

        let next = store(&config);
        assert_eq!(next.read("desktop"), Ok(desktop));
        assert_eq!(next.read("laptop-2"), Ok(laptop));
        // Taking both away leaves nothing of them in the file.
        let none = Tokens::default();
        next.write("desktop", &none, &YES).expect("written");
        assert_eq!(store(&config).read("desktop"), Ok(none));
        let names: Vec<_> = fs::read_dir(&folder)
            .expect("the folder")
            .map(|entry| entry.expect("an entry").file_name())
            .collect();
        assert_eq!(names, ["local.toml.tokens"], "and no half-written file");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt as _;
            let about = fs::metadata(folder.join("local.toml.tokens")).expect("the file");
            assert_eq!(about.permissions().mode() & 0o777, 0o600);
        }
        let _ = fs::remove_dir_all(folder);
    }

    #[test]
    fn a_damaged_file_is_an_error_that_does_not_show_a_token() {
        let folder = folder("damaged");
        let config = folder.join("local.toml");
        let secret = token(0xab).expose().to_owned();
        for text in [
            format!("[desktop]\nstored = \"{secret}\n"),
            format!("[desktop]\nstored = \"{secret}0\"\n"),
            format!("[desktop]\nstored = {secret}\n"),
            format!("[\"not a rig\"]\nstored = \"{secret}\"\n"),
        ] {
            fs::write(folder.join("local.toml.tokens"), &text).expect("the file");
            let store = store(&config);
            let problem = store.read("desktop").expect_err("damaged");
            assert!(problem.contains("damaged"), "{problem}");
            assert!(!problem.contains(&secret[..16]), "{problem}");
            // And it is not written over: the owner may still want it.
            assert!(store.write("desktop", &Tokens::default(), &YES).is_err());
            let kept = fs::read_to_string(folder.join("local.toml.tokens"));
            assert_eq!(kept.expect("the file"), text);
        }
        let _ = fs::remove_dir_all(folder);
    }

    #[test]
    fn a_write_that_is_not_wanted_any_more_changes_nothing() {
        let folder = folder("unwanted");
        let store = store(&folder.join("local.toml"));
        let tokens = Tokens {
            stored: None,
            pending: Some(token(1)),
        };
        assert!(store
            .write("desktop", &tokens, &AtomicBool::new(false))
            .is_err());
        assert_eq!(store.read("desktop"), Ok(Tokens::default()));
        assert!(!folder.join("local.toml.tokens").exists());
        let _ = fs::remove_dir_all(folder);
    }

    #[test]
    fn a_write_that_fails_is_not_remembered_as_done() {
        let folder = folder("fails");
        // The folder the file should go in is not there.
        let store = store(&folder.join("missing").join("local.toml"));
        let tokens = Tokens {
            stored: Some(token(1)),
            pending: None,
        };
        assert!(store.write("desktop", &tokens, &YES).is_err());
        assert_eq!(store.read("desktop"), Ok(Tokens::default()));
        let _ = fs::remove_dir_all(folder);
    }
}
