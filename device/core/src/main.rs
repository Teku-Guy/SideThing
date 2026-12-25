//! Side Thing device core binary: reads the command line, loads the config,
//! then serves the UI and its WebSocket and ticks the Pomodoro once a second.

use std::ffi::OsStr;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;
use std::time::Duration;

use tokio::net::TcpListener;

use sidething_device_core::agent::{AgentLink, Tcp};
use sidething_device_core::clock::{SetClock as _, SystemClock};
use sidething_device_core::config::{Config, EXAMPLE_NAME};
use sidething_device_core::hub::Hub;
use sidething_device_core::note;
use sidething_device_core::pomodoro::{Block, Pomodoro};
use sidething_device_core::timefile::{self, TimeFile};
use sidething_device_core::tokens::{TokenFile, TokenStore};

/// Names the config file when there is no path on the command line.
const CONFIG_ENV: &str = "SIDETHING_CONFIG";

/// The config next to the working folder, used when no file is named.
/// `config/example.toml` tells the owner to copy it there.
const LOCAL_CONFIG: &str = "config/local.toml";

/// The address to listen on unless `--host` says otherwise. Loopback: the UI
/// runs on the same device.
const DEFAULT_HOST: IpAddr = IpAddr::V4(Ipv4Addr::LOCALHOST);

/// The port `protocol/PROTOCOL.md` gives the UI link.
const DEFAULT_PORT: u16 = 8765;

const HOST_ARG: &str = "--host";
const PORT_ARG: &str = "--port";

/// The argument that names the folder of UI files.
const UI_ARG: &str = "--ui";

/// Names the folder of UI files when `--ui` is not given.
const UI_ENV: &str = "SIDETHING_UI";

/// The UI folder when nothing names one: right when run from the repo root.
const DEFAULT_UI: &str = "device/ui";

/// How long a stop waits for a token that is being written. A disk that hangs
/// does not keep the core from stopping.
const STOP_WAIT: Duration = Duration::from_secs(2);

/// What the command line and the environment asked for.
#[derive(Debug)]
struct Options {
    /// The config file named by the argument or the environment, if any.
    config: Option<PathBuf>,
    /// The folder served as the UI.
    ui: PathBuf,
    /// Where to listen.
    listen: SocketAddr,
}

/// The config file to read: the one that was named, else [`LOCAL_CONFIG`] when
/// it exists, else `None` for the built-in copy of `config/example.toml`.
fn config_source(named: Option<PathBuf>, local_exists: bool) -> Option<PathBuf> {
    named.or_else(|| local_exists.then(|| PathBuf::from(LOCAL_CONFIG)))
}

/// Read the options. An argument beats the environment. The environment values
/// are passed in so the tests do not touch the real environment.
fn options_from(
    args: &[String],
    config_env: Option<&OsStr>,
    ui_env: Option<&OsStr>,
) -> Result<Options, String> {
    let mut config: Option<PathBuf> = None;
    let mut ui: Option<PathBuf> = None;
    let mut host = DEFAULT_HOST;
    let mut port = DEFAULT_PORT;
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        match arg.as_str() {
            UI_ARG => match rest.next() {
                Some(folder) => ui = Some(PathBuf::from(folder)),
                None => return Err(format!("{UI_ARG} needs a folder")),
            },
            // An IP address, not a name: the core never looks a name up.
            HOST_ARG => match rest.next().map(|host| host.parse::<IpAddr>()) {
                Some(Ok(address)) => host = address,
                _ => return Err(format!("{HOST_ARG} needs an IP address, such as 127.0.0.1")),
            },
            PORT_ARG => match rest.next().map(|port| port.parse::<u16>()) {
                Some(Ok(number)) if number != 0 => port = number,
                _ => return Err(format!("{PORT_ARG} needs a port number from 1 to 65535")),
            },
            other if other.starts_with("--") => return Err(format!("unknown option {other}")),
            other if config.is_none() => config = Some(PathBuf::from(other)),
            other => {
                return Err(format!(
                    "only one config file is taken, {other} is a second"
                ))
            }
        }
    }
    Ok(Options {
        config: config.or_else(|| config_env.map(PathBuf::from)),
        ui: ui
            .or_else(|| ui_env.map(PathBuf::from))
            .unwrap_or_else(|| PathBuf::from(DEFAULT_UI)),
        listen: SocketAddr::new(host, port),
    })
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|arg| arg == "--help" || arg == "-h") {
        print!("{HELP}");
        return ExitCode::SUCCESS;
    }
    let options = match options_from(
        &args,
        std::env::var_os(CONFIG_ENV).as_deref(),
        std::env::var_os(UI_ENV).as_deref(),
    ) {
        Ok(options) => options,
        Err(problem) => return report(format_args!("{problem}\n\n{HELP}")),
    };
    // A file that was named and cannot be used is an error, not a reason to
    // fall back: the example's blocks would silently replace the owner's.
    // The same goes for config/local.toml when it exists.
    let source = config_source(options.config, Path::new(LOCAL_CONFIG).is_file());
    let loaded = match &source {
        Some(path) => Config::load(path),
        None => Config::example(),
    };
    let config = match loaded {
        Ok(config) => config,
        Err(problem) => return report(problem),
    };
    match &source {
        Some(path) => note!("config: {}", path.display()),
        None => note!("config: {EXAMPLE_NAME}"),
    }
    describe(&config.pomodoro);

    // One thread: the core serves one local browser and a one-second timer.
    let runtime = match tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(problem) => return report(format_args!("cannot start the runtime: {problem}")),
    };
    let beside = source.as_deref().unwrap_or(Path::new(LOCAL_CONFIG));
    let files = (TokenFile::next_to(beside), TimeFile::next_to(beside));
    let ended = runtime.block_on(run(config, files, options.ui, options.listen));
    runtime.shutdown_timeout(STOP_WAIT);
    match ended {
        Ok(()) => ExitCode::SUCCESS,
        Err(problem) => report(problem),
    }
}

/// Serve until the process is asked to stop.
async fn run(
    config: Config,
    (tokens, time): (TokenFile, TimeFile),
    ui: PathBuf,
    listen: SocketAddr,
) -> Result<(), std::io::Error> {
    let clock = Arc::new(match config.set_clock {
        true => SystemClock::that_sets_the_system(),
        false => SystemClock::new(),
    });
    // Read here and not on another thread: nothing is being served yet, and
    // the config was read the same way a moment ago.
    match timefile::read(&time) {
        Ok(Some(saved)) => {
            clock.restore(saved.unix_ms, saved.utc_offset_min);
            note!("time: counting on from the saved one, rough until a PC sets it");
        }
        Ok(None) => note!("time: not known until a PC sets it"),
        Err(problem) => note!("time: not known until a PC sets it ({problem})"),
    }
    let pomodoro = Pomodoro::new(config.pomodoro, clock.as_ref())
        .map_err(|problem| std::io::Error::other(problem.to_string()))?;
    let rigs = config.rigs.iter().map(|rig| rig.name.clone()).collect();
    let on_device = listen.ip().is_loopback();
    let hub = Hub::with_agents(pomodoro, clock.clone(), rigs, on_device);

    let listener = TcpListener::bind(listen).await.map_err(|problem| {
        std::io::Error::other(format!("cannot listen on {listen}: {problem}"))
    })?;
    if !ui.is_dir() {
        note!(
            "warning: {} is not a folder, so there is no UI to serve (use {UI_ARG})",
            ui.display()
        );
    }
    if !on_device {
        note!(
            "warning: listening on {listen}, not loopback. Anyone who can reach this \
             address can drive the device: use it for development only. A pairing cannot \
             be accepted"
        );
    }
    note!("serving {} and /ws on http://{listen}", ui.display());

    let timer = {
        let hub = Arc::clone(&hub);
        tokio::spawn(async move { hub.run_ticks().await })
    };
    // Runs until the runtime stops.
    tokio::spawn(timefile::keep_saved(time, clock.clone(), Arc::clone(&hub)));
    let tokens = Arc::new(TokenStore::new(tokens));
    for rig in config.rigs {
        let link = AgentLink::new(
            rig.name,
            Tcp(rig.agent),
            Arc::clone(&hub),
            clock.clone(),
            Arc::clone(&tokens),
        );
        // Runs until the runtime stops.
        tokio::spawn(link.run());
    }
    // Not axum's graceful shutdown: that waits for every connection to close,
    // and a UI socket stays open. Dropping the server closes them all.
    let served = tokio::select! {
        served = axum::serve(listener, hub.router(ui)) => served,
        stopped = stop_signal() => {
            note!("{stopped}: stopping");
            Ok(())
        }
    };
    timer.abort();
    served
}

/// Wait for ctrl-c, or on Unix also SIGTERM (what systemd sends). Returns the
/// name of what arrived. If a handler cannot be installed, that signal is never
/// reported and keeps its default action.
async fn stop_signal() -> &'static str {
    let interrupt = async {
        if tokio::signal::ctrl_c().await.is_err() {
            std::future::pending::<()>().await;
        }
    };
    #[cfg(unix)]
    let terminate = async {
        use tokio::signal::unix::{signal, SignalKind};
        match signal(SignalKind::terminate()) {
            Ok(mut stream) => {
                stream.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = interrupt => "ctrl-c",
        () = terminate => "SIGTERM",
    }
}

/// Log the blocks once at start-up.
fn describe(blocks: &[Block]) {
    let spelled: Vec<String> = blocks
        .iter()
        .map(|block| format!("{} {} min", block.phase.as_str(), block.minutes))
        .collect();
    note!(
        "pomodoro: {} block(s): {}",
        blocks.len(),
        spelled.join(", ")
    );
}

/// Say what went wrong on stderr and fail.
fn report(problem: impl std::fmt::Display) -> ExitCode {
    eprintln!("{problem}");
    ExitCode::FAILURE
}

const HELP: &str = concat!(
    "sidething-device-core: the hub on the Car Thing\n",
    "\n",
    "usage: sidething-device-core [--ui <folder>] [--host <ip>] [--port <n>] [config.toml]\n",
    "\n",
    "  config.toml    the config with the Pomodoro blocks and the PCs to\n",
    "                 connect to. The tokens of paired PCs are kept in a file\n",
    "                 next to it, named after it with .tokens added, and the\n",
    "                 last time a PC told it in one with .time added. Without it,\n",
    "                 $SIDETHING_CONFIG, then config/local.toml if it exists,\n",
    "                 then the built-in config/example.toml\n",
    "  --ui <folder>  the UI files to serve. Without it, $SIDETHING_UI,\n",
    "                 then device/ui\n",
    "  --host <ip>    the address to listen on, default 127.0.0.1. Anything\n",
    "                 but loopback is for development only\n",
    "  --port <n>     the port to listen on, default 8765\n",
    "\n",
    "Serves the UI at / and its WebSocket at /ws.\n",
);

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|arg| (*arg).to_string()).collect()
    }

    #[test]
    fn nothing_means_the_built_in_example_and_the_repo_ui_folder() {
        let options = options_from(&args(&[]), None, None).expect("no arguments");
        assert_eq!(options.config, None);
        assert_eq!(options.ui, PathBuf::from(DEFAULT_UI));
        assert_eq!(options.listen.to_string(), "127.0.0.1:8765");
    }

    #[test]
    fn the_config_is_the_named_file_then_the_local_one_then_built_in() {
        let named = Some(PathBuf::from("mine.toml"));
        assert_eq!(config_source(named.clone(), true), named);
        assert_eq!(config_source(named.clone(), false), named);
        assert_eq!(config_source(None, true), Some(PathBuf::from(LOCAL_CONFIG)));
        assert_eq!(config_source(None, false), None);
    }

    #[test]
    fn host_and_port_move_the_listener() {
        let options = options_from(&args(&["--host", "0.0.0.0", "--port", "9000"]), None, None)
            .expect("an address");
        assert_eq!(options.listen.to_string(), "0.0.0.0:9000");
        let v6 = options_from(&args(&["--host", "::1"]), None, None).expect("an address");
        assert_eq!(v6.listen.to_string(), "[::1]:8765");
    }

    #[test]
    fn a_path_and_a_folder_are_taken_in_any_order() {
        let left = options_from(&args(&["my.toml", "--ui", "../ui"]), None, None).expect("both");
        let right = options_from(&args(&["--ui", "../ui", "my.toml"]), None, None).expect("both");
        for options in [left, right] {
            assert_eq!(options.config, Some(PathBuf::from("my.toml")));
            assert_eq!(options.ui, PathBuf::from("../ui"));
        }
    }

    #[test]
    fn the_environment_fills_in_but_an_argument_beats_it() {
        let env_config = Some(OsStr::new("env.toml"));
        let env_ui = Some(OsStr::new("env-ui"));
        let from_env = options_from(&args(&[]), env_config, env_ui).expect("the environment");
        assert_eq!(from_env.config, Some(PathBuf::from("env.toml")));
        assert_eq!(from_env.ui, PathBuf::from("env-ui"));

        let both = options_from(&args(&["mine.toml", "--ui", "mine"]), env_config, env_ui)
            .expect("the arguments");
        assert_eq!(both.config, Some(PathBuf::from("mine.toml")));
        assert_eq!(both.ui, PathBuf::from("mine"));
    }

    #[test]
    fn a_mistake_in_the_command_line_is_named() {
        for (list, wanted) in [
            (vec!["--ui"], "needs a folder"),
            (vec!["--nope"], "unknown option --nope"),
            (vec!["a.toml", "b.toml"], "b.toml is a second"),
            (vec!["--host"], "needs an IP address"),
            (vec!["--host", "example.local"], "needs an IP address"),
            (vec!["--port", "0"], "needs a port number"),
            (vec!["--port", "70000"], "needs a port number"),
        ] {
            let problem = options_from(&args(&list), None, None).expect_err("a mistake");
            assert!(problem.contains(wanted), "{problem}");
        }
    }

    #[test]
    fn the_help_names_what_the_code_uses() {
        let host = DEFAULT_HOST.to_string();
        let port = DEFAULT_PORT.to_string();
        for name in [
            CONFIG_ENV,
            UI_ENV,
            UI_ARG,
            HOST_ARG,
            PORT_ARG,
            DEFAULT_UI,
            LOCAL_CONFIG,
            &host,
            &port,
        ] {
            assert!(HELP.contains(name), "{name} is missing from the help");
        }
    }
}
