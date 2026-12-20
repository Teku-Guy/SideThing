//! The only place the agent starts another program: Windows' `schtasks.exe`.

use std::ffi::OsString;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Ask Task Scheduler for something. Tests answer in its place, because no test
/// may register a task on the machine that runs it.
pub trait Schtasks {
    /// What the program printed, and whether it succeeded.
    fn run(&mut self, args: &[&str]) -> (String, io::Result<()>);
}

/// The error for a step Windows did not do: the step, and what Windows said.
pub fn failed_to(doing: &str, said: &str, error: &io::Error) -> io::Error {
    let mut message = said.split_whitespace().collect::<Vec<_>>().join(" ");
    if message.is_empty() {
        message = error.to_string();
    }
    let hint = if refused(&message) {
        "; run this once from an administrator prompt that belongs to the same Windows account, \
         because the task follows the account that installs it"
    } else {
        ""
    };
    io::Error::other(format!("could not {doing}: {message}{hint}"))
}

/// Whether Windows refused for lack of rights. This reads its English text, so
/// other languages get the message without the hint.
pub fn refused(said: &str) -> bool {
    said.to_lowercase().contains("access is denied")
}

pub struct RunSchtasks;

impl Schtasks for RunSchtasks {
    fn run(&mut self, args: &[&str]) -> (String, io::Result<()>) {
        let output = schtasks_path(std::env::var_os("SystemRoot"))
            .and_then(|program| Command::new(program).args(args).output());
        match output {
            Ok(output) => {
                let mut said = String::from_utf8_lossy(&output.stdout).to_string();
                said.push_str(&String::from_utf8_lossy(&output.stderr));
                let result = match output.status.success() {
                    true => Ok(()),
                    false => Err(io::Error::other("schtasks.exe failed")),
                };
                (said, result)
            }
            Err(error) => (String::new(), Err(error)),
        }
    }
}

/// The full path, so a `schtasks.exe` lying beside the agent is never started.
fn schtasks_path(system_root: Option<OsString>) -> io::Result<PathBuf> {
    match system_root {
        Some(root) if !root.is_empty() => {
            Ok(Path::new(&root).join("System32").join("schtasks.exe"))
        }
        _ => Err(io::Error::new(
            io::ErrorKind::NotFound,
            "SystemRoot is not set, so schtasks.exe cannot be found",
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::schtasks_path;
    use std::path::Path;

    #[test]
    fn the_windows_copy_is_named_in_full() {
        let path = schtasks_path(Some("root".into())).unwrap();
        assert_eq!(
            path,
            Path::new("root").join("System32").join("schtasks.exe")
        );
        assert!(schtasks_path(None).is_err());
        assert!(schtasks_path(Some("".into())).is_err());
    }
}
