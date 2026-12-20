//! The one place the agent starts another program, and the three answers of
//! Windows' own scheduler that both commands have to handle.

use std::io;
use std::process::Command;

/// Ask Windows' own scheduler to do something. Install and uninstall are the
/// only callers, and the agent that serves never reaches this.
///
/// It is a trait rather than a call so the tests can stand in for Windows: the
/// wording of its answers is what the two commands read, so they have to be
/// tested against those words, and no test may register a task on the machine
/// running it.
pub trait Schtasks {
    /// Run the scheduler with these arguments and bring back everything it
    /// printed, together with whether it ended well.
    fn run(&mut self, args: &[&str]) -> (String, io::Result<()>);
}

/// The failure of a step that was asked of Windows: what was being done, what
/// Windows said, and, when it was refused, who has to do it instead.
///
/// A program that ends badly rarely explains itself, and when it does, it does
/// it in several lines that read badly inside a message. So what it printed is
/// squeezed onto one line and, if it printed nothing, the reason it ended is
/// used instead.
pub fn failed_to(doing: &str, said: &str, error: &io::Error) -> io::Error {
    let mut message = one_line(said);
    if message.is_empty() {
        message = error.to_string();
    }
    let text = if refused(&message) {
        // Being refused is not the end of what the person can do. A task that
        // starts someone's own program when they sign in does not normally need
        // administrator rights, but when it does, saying only "Access is denied"
        // leaves them with nowhere to go.
        format!(
            "could not {doing}: {message}; run this once as an administrator, though the agent \
             itself runs with normal rights"
        )
    } else {
        format!("could not {doing}: {message}")
    };
    io::Error::other(text)
}

/// Windows' way of saying there is no task by that name.
pub fn not_installed(said: &str) -> bool {
    said.to_lowercase().contains("cannot find the file")
}

/// Windows' way of saying whoever asked does not have the rights.
pub fn refused(said: &str) -> bool {
    said.to_lowercase().contains("access is denied")
}

/// The real scheduler: `schtasks.exe`, the program Windows ships for it, which is
/// the only program this agent ever starts. It is not behind a platform gate
/// because nothing here is platform-specific — the program simply is not there on
/// any other system, and the call says so in its own words.
pub struct RunSchtasks;

impl Schtasks for RunSchtasks {
    fn run(&mut self, args: &[&str]) -> (String, io::Result<()>) {
        match Command::new("schtasks.exe").args(args).output() {
            Ok(output) => {
                // Everything it printed, from both channels, because an error
                // comes out of the one nobody reads, and both are read here for
                // the few words that decide what happens next.
                let mut said = String::from_utf8_lossy(&output.stdout).to_string();
                said.push_str(&String::from_utf8_lossy(&output.stderr));
                let result = if output.status.success() {
                    Ok(())
                } else {
                    Err(io::Error::other("schtasks.exe ended badly"))
                };
                (said, result)
            }
            Err(error) => (String::new(), Err(error)),
        }
    }
}

/// Newlines and runs of spaces are not wanted in the middle of a message.
fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}
