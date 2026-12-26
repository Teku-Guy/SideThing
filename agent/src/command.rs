//! What the two programs do: run the agent, or one of the setup program's
//! commands (install, uninstall, pair, unpair, version).

use crate::clock::{Clock, SystemClock};
use crate::config::{self, ConfigFile};
use crate::logfile::LogFile;
use crate::media::{self, Media};
use crate::server::{is_near, Log, Server, Settings, Waits};
use crate::task::install::{install, uninstall, wait_until_closed};
use crate::task::schtasks::RunSchtasks;
use crate::task::TASK_NAME;
use sidething_protocol::MediaCommandKind;
#[cfg(any(windows, test))]
use sidething_protocol::MediaStatePayload;
#[cfg(windows)]
use sidething_protocol::{MediaCommandPayload, MediaSource};
use std::convert::Infallible;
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
    Pair,
    Unpair,
    Version,
    /// Say what plays, or with a command, drive it once.
    Media(Option<MediaCommandKind>),
}

/// Read the arguments. Anything extra is an error, so `uninstall --help` does
/// not uninstall.
pub fn parse(args: &[String]) -> Result<Command, String> {
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match args[..] {
        [] => Ok(Command::Run),
        ["install"] => Ok(Command::Install),
        ["uninstall"] => Ok(Command::Uninstall),
        ["pair"] => Ok(Command::Pair),
        ["unpair"] => Ok(Command::Unpair),
        ["version"] => Ok(Command::Version),
        ["media"] => Ok(Command::Media(None)),
        ["media", "play_pause"] => Ok(Command::Media(Some(MediaCommandKind::PlayPause))),
        ["media", "next"] => Ok(Command::Media(Some(MediaCommandKind::Next))),
        ["media", "prev"] => Ok(Command::Media(Some(MediaCommandKind::Prev))),
        _ => Err(format!(
            "unknown command {:?}: side-agent-setup.exe takes install, uninstall, pair, unpair, \
             version, media (alone, or with play_pause, next or prev), or nothing at all",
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
        Ok(Command::Pair) => own_config().and_then(|config| pair(&config, SystemClock.now_ms())),
        Ok(Command::Unpair) => own_config().and_then(|config| unpair(&config)),
        Ok(Command::Version) => Ok(VERSION.to_string()),
        Ok(Command::Media(command)) => try_media(command),
        Err(message) => Err(message),
    };
    match &outcome {
        Ok(said) => println!("{said}"),
        Err(message) => eprintln!("{message}"),
    }
    i32::from(outcome.is_err())
}

/// What Windows says is playing, in words, after doing `command` if there is
/// one. It is the same look the agent takes, so it shows what a device would.
#[cfg(windows)]
fn try_media(command: Option<MediaCommandKind>) -> Result<String, String> {
    use media::Player;
    let mut player = media::windows::Sessions::open()?;
    if let Some(command) = command {
        let command = MediaCommandPayload {
            source: MediaSource::Pc,
            command,
            value: None,
        };
        player
            .act(&command)
            .map_err(|refused| format!("not done: {}", refused.code()))?;
        // The player takes a moment to say what it did.
        std::thread::sleep(Duration::from_millis(400));
    }
    let playing = match player.read()? {
        Some(reading) => {
            let cover = match &reading.art {
                Some(art) => format!(", cover {} KB {}", art.bytes.len() / 1024, art.mime),
                None => ", no cover".to_string(),
            };
            said_of(&media::state_of(&reading)) + &cover
        }
        None => "nothing is playing: no app has told Windows that it plays".to_string(),
    };
    Ok(match player.volume() {
        Some(pct) => format!("{playing}\nPC volume {pct}%"),
        None => format!("{playing}\nPC volume: Windows gives no sound output"),
    })
}

#[cfg(not(windows))]
fn try_media(_: Option<MediaCommandKind>) -> Result<String, String> {
    Err("only Windows is asked what plays".to_string())
}

/// A `media.state` as one line for a person.
#[cfg(any(windows, test))]
fn said_of(state: &MediaStatePayload) -> String {
    let clock = |ms: u64| format!("{}:{:02}", ms / 60_000, ms / 1000 % 60);
    let by = match state.artist.as_str() {
        "" => String::new(),
        artist => format!(" by {artist}"),
    };
    format!(
        "{}: {:?}{by}, {} at {} of {}{}",
        state.app,
        state.title,
        if state.playing { "playing" } else { "paused" },
        clock(state.position_ms),
        clock(state.duration_ms),
        if state.can_seek { "" } else { ", cannot seek" },
    )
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

const NO_CONFIG: &str = "SIDETHING_CONFIG and LOCALAPPDATA are both unset";

fn own_config() -> Result<PathBuf, String> {
    config_in(
        std::env::var_os("SIDETHING_CONFIG").as_deref(),
        std::env::var_os("LOCALAPPDATA").as_deref(),
    )
    .ok_or_else(|| NO_CONFIG.to_string())
}

/// What to say about a config that a `git add` could pick up.
fn git_warning(config: &Path) -> Option<String> {
    config::in_git_work_tree(config).then(|| {
        format!(
            "warning: {} is inside a git work tree. The pairing token is written into it, so \
             make sure git ignores it",
            config.display()
        )
    })
}

/// Open pairing for two minutes. Only this command does: the running agent
/// offers a token to nobody until the person at the PC has asked for it.
pub fn pair(config: &Path, now_ms: u64) -> Result<String, String> {
    // Whether a device is paired already is looked at inside, under the lock.
    config::open_pairing(config, now_ms).map_err(|error| match error {
        config::OpenError::AlreadyPaired => {
            "already paired: run side-agent-setup.exe unpair first, then pair again".to_string()
        }
        config::OpenError::Failed(error) => {
            format!("could not open pairing for {}: {error}", config.display())
        }
    })?;
    let mut said = "pairing is open for 2 minutes: connect the Car Thing and press its button \
                    when it asks to pair with this PC"
        .to_string();
    if let Some(warning) = git_warning(config) {
        said = format!("{warning}\n{said}");
    }
    Ok(said)
}

/// Forget the paired device, and take back a pairing that is under way. The
/// running agent reads the config for every new link and every 15 seconds on
/// an open one, so this needs no restart.
pub fn unpair(config: &Path) -> Result<String, String> {
    let did = config::remove_token(config)
        .map_err(|error| format!("could not unpair {}: {error}", config.display()))?;
    Ok(match (did.had_token, did.closed_pairing) {
        (true, _) => {
            "unpaired: no new login succeeds from now on, until a device pairs again. \
                      A link that is open right now, or was at the last step of its login, is \
                      closed within about 15 seconds (up to 30 if the agent's disk does not answer)"
                .to_string()
        }
        (false, true) => "pairing is closed again: nothing was paired, and an offer that was \
                          out is taken back"
            .to_string(),
        (false, false) => {
            "not paired: there was no token to remove and pairing was not open".to_string()
        }
    })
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
    // `rig` under [agent] in the config comes first, then this.
    let rig = std::env::var("SIDETHING_RIG").unwrap_or_else(|_| "desktop".to_string());
    say(&format!("side-agent {VERSION} started"));

    // One thread is enough for one device, and keeps the agent small. So does
    // one thread for the disk: nothing depends on there being only one, the
    // config's lock keeps readers and writers apart whatever their number.
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_io()
        .enable_time()
        .max_blocking_threads(1)
        .build();
    match (runtime, own_config()) {
        (Ok(runtime), Ok(config)) => {
            runtime.block_on(async { match listen(&config, &rig, &say).await {} })
        }
        (Err(error), _) => say(&format!("not listening: {error}")),
        (_, Err(problem)) => say(&format!("not listening: {problem}")),
    }
    // Nothing can be served, and leaving would only get the agent started again.
    loop {
        std::thread::park();
    }
}

/// Serve the WebSocket for as long as the program runs. While that cannot be
/// done, say why once and keep trying: nothing is served without a config
/// that names an address.
async fn listen(config: &Path, rig: &str, say: &Log) -> Infallible {
    let mut said = String::new();
    // One look at the player for the whole run, whatever happens to the socket.
    let media = watch_media(say);
    loop {
        match open(config, rig, say, Some(&media)).await {
            Ok(server) => {
                // The address went away, perhaps: as when the USB link is
                // unplugged (guess: not seen on hardware yet).
                let error = server.run().await;
                say(&format!("stopped listening, and will try again: {error}"));
                said.clear();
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

/// Start asking Windows what plays. Anywhere else there is never a player.
fn watch_media(say: &Log) -> Media {
    let say = Arc::clone(say);
    let now_ms = || SystemClock.now_ms();
    #[cfg(windows)]
    let open = media::windows::Sessions::open;
    #[cfg(not(windows))]
    let open = || Err::<media::Nothing, String>("only Windows is asked what plays".to_string());
    media::start(open, now_ms, move |line: &str| say(line), media::ASK_EVERY)
}

/// Read the config and listen where it says.
async fn open(path: &Path, rig: &str, say: &Log, media: Option<&Media>) -> Result<Server, String> {
    let config = config::load(path)?;
    let Some(address) = config.listen else {
        let path = path.display();
        return Err(format!("{path} has no `listen` under [agent]"));
    };
    let rig = config.rig.unwrap_or_else(|| rig.to_string());
    let settings = Settings {
        rig: rig.clone(),
        version: VERSION.to_string(),
        store: Arc::new(ConfigFile::logging(path, Arc::clone(say))),
        clock: Box::new(SystemClock),
        log: Arc::clone(say),
        waits: Waits::default(),
        serve_own_addresses: None,
        media: media.cloned(),
    };
    let server = Server::bind(address, settings)
        .await
        .map_err(|error| format!("could not listen on {address}: {error}"))?;
    let paired = match config.token {
        Some(_) => "paired",
        None => "not paired: run side-agent-setup.exe pair to let a device pair",
    };
    say(&format!("listening on {address} as {rig}, {paired}"));
    if let Some(warning) = git_warning(path) {
        say(&warning);
    }
    if !is_near(address.ip()) {
        say(&format!(
            "warning: {} is not a loopback, link-local or private address, so the agent may be \
             reachable from further away than the USB link",
            address.ip()
        ));
    }
    Ok(server)
}

#[cfg(test)]
mod tests {
    use super::{config_in, dispatch, log_in, open, pair, parse, unpair, Command, LOG_MAX_BYTES};
    use super::{said_of, MediaCommandKind, MediaStatePayload};
    use crate::config;
    use crate::server::Log;
    use crate::testutil::TempDir;
    use std::ffi::OsStr;
    use std::fs;

    #[test]
    fn what_plays_is_said_in_one_line_and_media_takes_three_commands() {
        let state = MediaStatePayload {
            source: sidething_protocol::MediaSource::Pc,
            app: "Chrome".to_string(),
            title: "A video".to_string(),
            artist: String::new(),
            position_ms: 65_000,
            duration_ms: 600_000,
            playing: true,
            can_seek: false,
            art_url: None,
        };
        let said = said_of(&state);
        let expected = "Chrome: \"A video\", playing at 1:05 of 10:00, cannot seek";
        assert_eq!(said, expected);
        let media = |words: &[&str]| {
            let words: Vec<String> = words.iter().map(|word| word.to_string()).collect();
            parse(&words)
        };
        assert_eq!(media(&["media"]), Ok(Command::Media(None)));
        let next = Command::Media(Some(MediaCommandKind::Next));
        assert_eq!(media(&["media", "next"]), Ok(next));
        assert!(media(&["media", "volume"]).is_err());
    }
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
            (&["pair"], Command::Pair),
            (&["unpair"], Command::Unpair),
            (&["version"], Command::Version),
        ] {
            assert_eq!(parse(&args(words)), Ok(command));
        }
    }

    #[test]
    fn anything_else_is_refused_and_lists_the_commands() {
        for words in [&["intall"][..], &["uninstall", "--help"], &[""]] {
            let message = parse(&args(words)).unwrap_err();
            let commands = [
                "install",
                "uninstall",
                "pair",
                "unpair",
                "version",
                "nothing",
            ];
            for part in commands.into_iter().chain([words[0]]) {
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
        let opened = open(&path, "desktop", &say, None).await;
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

    const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    #[test]
    fn pair_opens_pairing_for_two_minutes_and_only_while_unpaired() {
        let dir = TempDir::new("pair");
        let path = dir.join("side-agent").join("local.toml");
        let now = 1_766_140_000_000;
        assert!(!config::pairing_is_open(&path, now));

        let said = pair(&path, now).unwrap();
        assert!(said.contains("open for 2 minutes"), "{said}");
        assert!(config::pairing_is_open(&path, now + 119_000));
        assert!(!config::pairing_is_open(&path, now + 121_000));
        assert!(
            !path.exists(),
            "opening pairing writes no config and no token"
        );

        // A paired agent is not opened again by accident.
        fs::remove_file(config::pairing_file(&path)).unwrap();
        fs::write(&path, format!("[agent]\ntoken = \"{TOKEN}\"\n")).unwrap();
        let refused = pair(&path, now).unwrap_err();
        assert!(refused.contains("already paired"), "{refused}");
        assert!(!refused.contains(TOKEN));
        assert!(!config::pairing_is_open(&path, now));

        fs::write(&path, "[agent\n").unwrap();
        assert!(pair(&path, now)
            .unwrap_err()
            .contains("could not open pairing"));
        // Nor is a folder that cannot be made "already paired".
        let in_the_way = dir.join("not-a-folder");
        fs::write(&in_the_way, "").unwrap();
        let refused = pair(&in_the_way.join("local.toml"), now).unwrap_err();
        assert!(refused.contains("could not open pairing"), "{refused}");
        assert!(!refused.contains("already paired"), "{refused}");
        assert!(!config::pairing_is_open(&path, now));
    }

    #[test]
    fn unpair_takes_the_token_out_and_closes_pairing() {
        let dir = TempDir::new("unpair");
        let path = dir.join("local.toml");
        assert!(unpair(&path).unwrap().starts_with("not paired"));

        let text = format!("[agent]\nrig = \"desktop\" # mine\ntoken = \"{TOKEN}\"\n");
        fs::write(&path, text).unwrap();
        fs::write(config::pairing_file(&path), "5 abcd").unwrap();
        let said = unpair(&path).unwrap();
        assert!(said.starts_with("unpaired"), "{said}");
        assert!(!said.contains(TOKEN));
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "[agent]\nrig = \"desktop\" # mine\n"
        );
        assert!(!config::pairing_is_open(&path, 5));
        // Now pairing can be opened again.
        assert!(pair(&path, 5).is_ok());

        // Closing a pairing that was open is said, not "there was no token".
        let said = unpair(&path).unwrap();
        assert!(said.starts_with("pairing is closed again"), "{said}");
        assert!(!config::pairing_is_open(&path, 5));
        let said = unpair(&path).unwrap();
        assert!(said.contains("pairing was not open"), "{said}");

        // A pairing that could not be closed is not reported as closed.
        let stuck = config::pairing_file(&path);
        fs::create_dir(&stuck).unwrap();
        fs::write(stuck.join("held"), "").unwrap();
        let failed = unpair(&path).unwrap_err();
        assert!(failed.contains("pairing may still be open"), "{failed}");
    }
}
