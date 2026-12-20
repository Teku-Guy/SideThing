//! What the two programs do: run the agent, or one of three commands.

use crate::logfile::LogFile;
use crate::task::install::{install, uninstall, wait_until_closed};
use crate::task::schtasks::RunSchtasks;
use crate::task::TASK_NAME;
use std::ffi::OsStr;
use std::io;
use std::path::{Path, PathBuf};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// The size limit of the log. One older file of the same size is kept.
pub const LOG_MAX_BYTES: u64 = 256 * 1024;

const FOLDER_NAME: &str = "sidething-agent";

#[derive(Debug, PartialEq, Eq)]
pub enum Command {
    Run,
    Install,
    Uninstall,
    Version,
}

/// Read the arguments. Anything extra is an error, so `uninstall --help` does
/// not uninstall.
pub fn parse(args: &[String]) -> Result<Command, String> {
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match args[..] {
        [] => Ok(Command::Run),
        ["install"] => Ok(Command::Install),
        ["uninstall"] => Ok(Command::Uninstall),
        ["version"] => Ok(Command::Version),
        _ => Err(format!(
            "unknown command {:?}: sidething-agent.exe takes install, uninstall, version, or \
             nothing at all",
            args.join(" ")
        )),
    }
}

/// Do what the arguments ask and return the exit code. The windowless program
/// passes false, because it may have no output to print to.
pub fn dispatch(args: &[String], has_console: bool) -> i32 {
    let outcome = match parse(args) {
        Ok(Command::Run) => serve(has_console),
        Ok(Command::Install) => do_install().map_err(|error| error.to_string()),
        Ok(Command::Uninstall) => do_uninstall().map_err(|error| error.to_string()),
        Ok(Command::Version) => Ok(VERSION.to_string()),
        Err(message) => Err(message),
    };
    match &outcome {
        Ok(said) if has_console => println!("{said}"),
        Err(message) if has_console => eprintln!("{message}"),
        _ => {}
    }
    i32::from(outcome.is_err())
}

fn do_install() -> io::Result<String> {
    let user = signed_in()?;
    // Named after this process, so two installs do not share a file.
    let xml = std::env::temp_dir().join(format!("{FOLDER_NAME}-{}.xml", std::process::id()));
    let wait = &mut wait_until_closed;
    install(&own_folder()?, &xml, &user, &mut RunSchtasks, wait)?;
    Ok(format!(
        "installed: {TASK_NAME} starts when {user} signs in"
    ))
}

fn do_uninstall() -> io::Result<String> {
    uninstall(&own_folder()?, &mut RunSchtasks, &mut wait_until_closed)?;
    Ok(format!("uninstalled: {TASK_NAME} is stopped and removed"))
}

/// The folder this program is in, which has to hold the windowless one too.
fn own_folder() -> io::Result<PathBuf> {
    let program = std::env::current_exe()?;
    Ok(program.parent().unwrap_or(Path::new(".")).to_path_buf())
}

/// The account the task belongs to, as `DOMAIN\name`.
fn signed_in() -> io::Result<String> {
    match (std::env::var("USERDOMAIN"), std::env::var("USERNAME")) {
        (Ok(domain), Ok(name)) if !domain.is_empty() && !name.is_empty() => {
            Ok(format!("{domain}\\{name}"))
        }
        _ => Err(io::Error::new(
            io::ErrorKind::NotFound,
            "install needs USERDOMAIN and USERNAME, and one of them is not set",
        )),
    }
}

/// The log under an application-data folder, or none without such a folder.
fn log_in(local_app_data: Option<&OsStr>) -> Option<LogFile> {
    let root = local_app_data.filter(|root| !root.is_empty())?;
    let path = Path::new(root).join(FOLDER_NAME).join("agent.log");
    Some(LogFile::new(path, LOG_MAX_BYTES))
}

/// Run the agent. It does not return: the task would start it again within five
/// minutes.
fn serve(has_console: bool) -> ! {
    let log = log_in(std::env::var_os("LOCALAPPDATA").as_deref());
    // A line that cannot be logged is not a reason to stop.
    let say = |line: &str| {
        let logged = log.as_ref().map_or(Ok(()), |log| log.write(line));
        if has_console {
            println!("{line}");
            if let Err(error) = logged {
                eprintln!("could not write the log: {error}");
            }
        }
    };
    let rig = std::env::var("SIDETHING_RIG").unwrap_or_else(|_| "desktop".to_string());
    say(&format!("sidething-agent {VERSION} started on {rig}"));

    // The WebSocket server (#34) goes here.
    loop {
        std::thread::park();
    }
}

#[cfg(test)]
mod tests {
    use super::{dispatch, log_in, parse, Command, LOG_MAX_BYTES};
    use crate::testutil::TempDir;
    use std::ffi::OsStr;

    fn args(words: &[&str]) -> Vec<String> {
        words.iter().map(|word| word.to_string()).collect()
    }

    #[test]
    fn each_command_is_one_word() {
        for (words, command) in [
            (&[][..], Command::Run),
            (&["install"], Command::Install),
            (&["uninstall"], Command::Uninstall),
            (&["version"], Command::Version),
        ] {
            assert_eq!(parse(&args(words)), Ok(command));
        }
    }

    #[test]
    fn anything_else_is_refused_and_lists_the_commands() {
        for words in [&["intall"][..], &["uninstall", "--help"], &[""]] {
            let message = parse(&args(words)).unwrap_err();
            for part in [words[0], "install", "uninstall", "version", "nothing"] {
                assert!(message.contains(part), "{message:?} lacks {part:?}");
            }
        }
    }

    /// Running the agent is left out, because that does not return.
    #[test]
    fn the_exit_code_says_whether_it_worked() {
        assert_eq!(dispatch(&args(&["version"]), false), 0);
        assert_eq!(dispatch(&args(&["intall"]), false), 1);
    }

    #[test]
    fn the_log_goes_under_the_application_data_folder() {
        assert!(log_in(None).is_none());
        assert!(log_in(Some(OsStr::new(""))).is_none());

        let dir = TempDir::new("log-here");
        let log = log_in(Some(dir.path().as_os_str())).unwrap();
        log.write("hello").unwrap();
        assert!(dir.join("sidething-agent").join("agent.log").is_file());
        assert_eq!(LOG_MAX_BYTES, 256 * 1024);
    }
}
