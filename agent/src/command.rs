//! What the two programs do: run the agent, or one of three commands.

use crate::clock::SystemClock;
use crate::config::{self, ConfigFile};
use crate::logfile::LogFile;
use crate::server::{Log, Server, Settings, Waits};
use crate::task::install::{install, uninstall, wait_until_closed};
use crate::task::schtasks::RunSchtasks;
use crate::task::TASK_NAME;
use std::ffi::OsStr;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// The size limit of the log. One older file of the same size is kept.
pub const LOG_MAX_BYTES: u64 = 256 * 1024;

const FOLDER_NAME: &str = "side-agent";

/// The config file's name in the agent's own folder.
const CONFIG_NAME: &str = "local.toml";

/// How long until the config is read and the address tried again. The USB
/// link is not there while the Car Thing is unplugged, and comes back later.
const RETRY: Duration = Duration::from_secs(5);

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
            "unknown command {:?}: side-agent-setup.exe takes install, uninstall, version, or \
             nothing at all",
            args.join(" ")
        )),
    }
}

/// Do what the arguments ask, print the answer and return the exit code.
pub fn dispatch(args: &[String]) -> i32 {
    let outcome = match parse(args) {
        Ok(Command::Run) => serve(true),
        Ok(Command::Install) => do_install().map_err(|error| error.to_string()),
        Ok(Command::Uninstall) => do_uninstall().map_err(|error| error.to_string()),
        Ok(Command::Version) => Ok(VERSION.to_string()),
        Err(message) => Err(message),
    };
    match &outcome {
        Ok(said) => println!("{said}"),
        Err(message) => eprintln!("{message}"),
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

/// The agent's config: the file `SIDETHING_CONFIG` names, or `local.toml` next
/// to the log. That folder is in no repository, so a token there cannot be
/// committed.
fn config_in(named: Option<&OsStr>, local_app_data: Option<&OsStr>) -> Option<PathBuf> {
    if let Some(named) = named.filter(|named| !named.is_empty()) {
        return Some(PathBuf::from(named));
    }
    let root = local_app_data.filter(|root| !root.is_empty())?;
    Some(Path::new(root).join(FOLDER_NAME).join(CONFIG_NAME))
}

/// Run the agent. It does not return: the task would start it again within five
/// minutes. Without a console, it only writes to the log.
pub fn serve(has_console: bool) -> ! {
    let log = log_in(std::env::var_os("LOCALAPPDATA").as_deref());
    // A line that cannot be logged is not a reason to stop.
    let say: Log = Arc::new(move |line: &str| {
        let logged = log.as_ref().map_or(Ok(()), |log| log.write(line));
        if has_console {
            println!("{line}");
            if let Err(error) = logged {
                eprintln!("could not write the log: {error}");
            }
        }
    });
    let rig = std::env::var("SIDETHING_RIG").unwrap_or_else(|_| "desktop".to_string());
    say(&format!("side-agent {VERSION} started on {rig}"));

    let config = config_in(
        std::env::var_os("SIDETHING_CONFIG").as_deref(),
        std::env::var_os("LOCALAPPDATA").as_deref(),
    );
    // One thread is enough for one device, and keeps the agent small.
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_io()
        .enable_time()
        .build();
    match (runtime, config) {
        (Ok(runtime), Some(config)) => runtime.block_on(listen(&config, &rig, &say)),
        (Err(error), _) => say(&format!("not listening: {error}")),
        (_, None) => say("not listening: SIDETHING_CONFIG and LOCALAPPDATA are both unset"),
    }
    loop {
        std::thread::park();
    }
}

/// Serve the WebSocket for as long as the program runs. While that cannot be
/// done, say why once and keep trying: nothing is served without a config
/// that names an address.
async fn listen(config: &Path, rig: &str, say: &Log) {
    let mut said = String::new();
    loop {
        match open(config, rig, say).await {
            Ok(server) => {
                said.clear();
                server.run().await;
            }
            Err(problem) if problem != said => {
                say(&format!("not listening: {problem}"));
                said = problem;
            }
            Err(_) => {}
        }
        tokio::time::sleep(RETRY).await;
    }
}

/// Read the config and listen where it says.
async fn open(path: &Path, rig: &str, say: &Log) -> Result<Server, String> {
    let config = config::load(path)?;
    let Some(address) = config.listen else {
        let path = path.display();
        return Err(format!("{path} has no `listen` under [agent]"));
    };
    let rig = config.rig.unwrap_or_else(|| rig.to_string());
    let settings = Settings {
        rig: rig.clone(),
        version: VERSION.to_string(),
        token: config.token,
        store: Box::new(ConfigFile::new(path)),
        clock: Box::new(SystemClock),
        log: Arc::clone(say),
        waits: Waits::default(),
    };
    let server = Server::bind(address, settings)
        .await
        .map_err(|error| format!("could not listen on {address}: {error}"))?;
    let paired = match server.is_paired() {
        true => "paired",
        false => "not paired: the first device to connect is offered a token",
    };
    say(&format!("listening on {address} as {rig}, {paired}"));
    Ok(server)
}

#[cfg(test)]
mod tests {
    use super::{config_in, dispatch, log_in, open, parse, Command, LOG_MAX_BYTES};
    use crate::server::Log;
    use crate::testutil::TempDir;
    use std::ffi::OsStr;
    use std::fs;
    use std::path::Path;
    use std::sync::{Arc, Mutex};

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
        assert_eq!(dispatch(&args(&["version"])), 0);
        assert_eq!(dispatch(&args(&["intall"])), 1);
    }

    #[test]
    fn the_log_goes_under_the_application_data_folder() {
        assert!(log_in(None).is_none());
        assert!(log_in(Some(OsStr::new(""))).is_none());

        let dir = TempDir::new("log-here");
        let log = log_in(Some(dir.path().as_os_str())).unwrap();
        log.write("hello").unwrap();
        assert!(dir.join("side-agent").join("agent.log").is_file());
        assert_eq!(LOG_MAX_BYTES, 256 * 1024);
    }

    #[test]
    fn the_config_is_the_named_file_or_the_one_next_to_the_log() {
        let (named, root) = (OsStr::new("somewhere.toml"), OsStr::new("data"));
        assert_eq!(config_in(None, None), None);
        assert_eq!(config_in(Some(OsStr::new("")), Some(OsStr::new(""))), None);
        let beside_the_log = Path::new("data").join("side-agent").join("local.toml");
        assert_eq!(config_in(None, Some(root)), Some(beside_the_log.clone()));
        assert_eq!(
            config_in(Some(OsStr::new("")), Some(root)),
            Some(beside_the_log)
        );
        let named_file = Some(Path::new("somewhere.toml").to_path_buf());
        assert_eq!(config_in(Some(named), Some(root)), named_file);
        assert_eq!(config_in(Some(named), None), named_file);
    }

    /// The log lines of one attempt to start listening.
    async fn try_open(config: Option<&str>) -> (Result<String, String>, Vec<String>) {
        let dir = TempDir::new("open");
        let path = dir.join("local.toml");
        if let Some(text) = config {
            fs::write(&path, text).unwrap();
        }
        let lines = Arc::new(Mutex::new(Vec::new()));
        let keep = Arc::clone(&lines);
        let say: Log = Arc::new(move |line: &str| keep.lock().unwrap().push(line.to_string()));
        let opened = open(&path, "desktop", &say).await;
        let address = opened.map(|server| server.local_addr().unwrap().ip().to_string());
        let lines = lines.lock().unwrap().clone();
        (address, lines)
    }

    #[tokio::test]
    async fn nothing_is_served_without_a_config_that_names_an_address() {
        let (missing, lines) = try_open(None).await;
        assert!(missing.unwrap_err().contains("could not read"));
        assert!(lines.is_empty());

        let (no_address, _) = try_open(Some("[agent]\nrig = \"desktop\"\n")).await;
        assert!(no_address.unwrap_err().contains("no `listen`"));
    }

    #[tokio::test]
    async fn a_wildcard_address_in_the_config_is_refused_with_the_reason() {
        for listen in ["0.0.0.0:7420", "[::]:7420"] {
            let config = format!("[agent]\nlisten = \"{listen}\"\n");
            let (opened, lines) = try_open(Some(&config)).await;
            let problem = opened.unwrap_err();
            for part in ["refusing to listen on", listen, "every network"] {
                assert!(problem.contains(part), "{problem:?} lacks {part:?}");
            }
            assert!(lines.is_empty(), "nothing was opened: {lines:?}");
        }
    }

    #[tokio::test]
    async fn it_listens_only_on_the_address_in_the_config() {
        // Port 0 is refused in a config, so take a free port first.
        let free = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = free.local_addr().unwrap().port();
        drop(free);
        let config = format!("[agent]\nrig = \"rig-2\"\nlisten = \"127.0.0.1:{port}\"\n");
        let (opened, lines) = try_open(Some(&config)).await;
        assert_eq!(opened.unwrap(), "127.0.0.1");
        let expected = format!("listening on 127.0.0.1:{port} as rig-2, not paired");
        assert!(lines[0].starts_with(&expected), "{lines:?}");
    }
}
