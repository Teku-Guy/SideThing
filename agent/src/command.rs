//! What the programs do when they are typed at, and what they do when they are
//! not.
//!
//! Three commands and one run. The commands are the whole surface a person sees
//! on the machine: install, uninstall, version. Everything past them belongs to
//! the agent that serves, which starts here and stops being this module's
//! business.

use crate::logfile::LogFile;
use crate::task::install::{install, uninstall};
use crate::task::schtasks::RunSchtasks;
use crate::task::TASK_NAME;
use std::ffi::OsStr;
use std::io;
use std::path::{Path, PathBuf};

/// What `version` answers, and what the log says the agent is.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// The log is capped at this and one `.old` on top of it. Two hundred and fifty
/// six kilobytes is a few thousand lines: enough to read what happened this week,
/// far too little to fill a drive over a year.
pub const LOG_MAX_BYTES: u64 = 256 * 1024;

/// The folder under the person's application-data folder that holds the log. It
/// is the agent's own, named for it, so nothing else has to share it or guess what
/// is in it.
const FOLDER_NAME: &str = "sidething-agent";

/// The log's name. `.log` because a person opens it in Notepad.
const LOG_NAME: &str = "agent.log";

/// A command a person typed.
#[derive(Debug, PartialEq, Eq)]
pub enum Command {
    Install,
    Uninstall,
    Version,
}

/// Turn one argument into a command, or say what the program takes instead.
/// The message is the only thing someone who mistyped gets, so it names what they
/// typed and lists what is there to type, including running it with nothing at
/// all — which is not a mistake but how the agent is started.
pub fn parse(name: &str) -> Result<Command, String> {
    match name {
        "install" => Ok(Command::Install),
        "uninstall" => Ok(Command::Uninstall),
        "version" => Ok(Command::Version),
        other => Err(format!(
            "unknown command {other:?}: sidething-agent.exe takes install, uninstall, version, or \
             nothing at all"
        )),
    }
}

/// Do a command and say the one line to report.
pub fn run(command: Command) -> io::Result<String> {
    match command {
        Command::Install => {
            let exe = std::env::current_exe()?;
            let folder = install_folder(&exe);
            let user = signed_in()?;
            // The definition goes to Windows as a file. A name with this process
            // in it keeps two installs out of each other's way, and install
            // deletes it again whether it worked or not.
            let xml =
                std::env::temp_dir().join(format!("{FOLDER_NAME}-task-{}.xml", std::process::id()));
            install(&folder, &xml, &user, &mut RunSchtasks)?;
            Ok(format!(
                "installed: {TASK_NAME} starts when {user} signs in"
            ))
        }
        Command::Uninstall => {
            uninstall(&mut RunSchtasks)?;
            Ok(format!("uninstalled: {TASK_NAME} is stopped and removed"))
        }
        Command::Version => Ok(VERSION.to_string()),
    }
}

/// The folder install registers: the one holding the program being typed at,
/// because that is the folder the windowless agent has to sit in as well.
pub fn install_folder(exe: &Path) -> PathBuf {
    exe.parent().unwrap_or(Path::new(".")).to_path_buf()
}

/// The person whose sign-in starts the task.
///
/// Windows already knows, and tells whoever it typed at through the environment:
/// the domain is the domain on a machine in one and the machine's own name
/// otherwise, which is exactly what the definition needs for the sign-in to be
/// that person's. Asking Windows directly would need the `windows` crate for one
/// string, and these two say the same thing.
fn signed_in() -> io::Result<String> {
    let domain = std::env::var("USERDOMAIN").unwrap_or_default();
    let name = std::env::var("USERNAME").unwrap_or_default();
    if domain.is_empty() || name.is_empty() {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            "install has to be typed by someone who is signed in: Windows does not say who that is \
             here",
        ));
    }
    Ok(format!("{domain}\\{name}"))
}

/// The path of the log under a given application-data folder.
pub fn log_path(local_app_data: &Path) -> PathBuf {
    local_app_data.join(FOLDER_NAME).join(LOG_NAME)
}

/// Open the log, or answer that there is none.
///
/// A log the agent cannot write is bad, and an agent that is not running is worse.
/// Whatever can stop this file — a drive that is full, a folder that cannot be
/// made, a viewer or a virus scan holding the previous one — does not stop the
/// agent serving, so the failure is swallowed here and the run goes on without a
/// log.
pub fn open_log(local_app_data: Option<&OsStr>) -> Option<LogFile> {
    let root = local_app_data.filter(|value| !value.is_empty())?;
    LogFile::open(log_path(Path::new(root)), LOG_MAX_BYTES).ok()
}

/// The agent is up. Write the one line that says so, then stay up.
///
/// It must not exit on its own: the task checks every five minutes and would start
/// it again, so an agent that finished its work would come back forever. There is
/// nothing to wait on yet, so this parks the thread and asks for no CPU at all.
///
/// Everything that comes next — the WebSocket server on `:7420` (ticket #34), the
/// config reload, the engine pollers — starts here, and none of it is built here.
pub fn serve(report_to_console: bool) -> ! {
    let rig = std::env::var("SIDETHING_RIG").unwrap_or_else(|_| "desktop".to_string());
    let root = std::env::var_os("LOCALAPPDATA");
    let log = open_log(root.as_deref());
    let said = match (&log, &root) {
        (Some(_), Some(root)) => format!("logging to {}", log_path(Path::new(root)).display()),
        (Some(_), None) => "logging to the log file".to_string(),
        (None, _) => "with no log file: nothing about this run will be written down".to_string(),
    };
    let line = format!("sidething-agent {VERSION} starting for rig '{rig}', {said}");
    if let Some(log) = &log {
        // A line that will not go into the log is not a reason to stop: the log is
        // already known to be unreliable if it says so.
        let _ = log.write(format!("{line}\n").as_bytes());
    }
    if report_to_console {
        println!("{line}");
    }
    loop {
        std::thread::park();
    }
}

/// What a program does with the arguments it was given, and what it tells
/// Windows about how it went: 0 for a command that did its work, 1 for anything
/// else, because a task that reported success would not be looked at again.
///
/// With no argument this is the run, and it does not come back — see [`serve`].
/// `report_to_console` is true for the program a person typed at and false for
/// the windowless one, where stdout may be no stream at all and printing on it
/// would stop the agent for the sake of a line nobody can read.
pub fn dispatch(args: &[String], report_to_console: bool) -> i32 {
    let Some(first) = args.first() else {
        serve(report_to_console)
    };
    let outcome = match parse(first) {
        Err(message) => Err(message),
        Ok(command) => run(command).map_err(|error| error.to_string()),
    };
    match outcome {
        Ok(said) => {
            if report_to_console {
                println!("{said}");
            }
            0
        }
        Err(message) => {
            if report_to_console {
                eprintln!("{message}");
            }
            1
        }
    }
}

#[cfg(test)]
mod tests;
