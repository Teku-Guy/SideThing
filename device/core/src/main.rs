//! Side Thing device core binary: reads the command line, loads the config,
//! then serves the UI and its WebSocket and ticks the Pomodoro once a second.

use std::ffi::OsStr;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use tokio::net::TcpListener;

use sidething_device_core::clock::SystemClock;
use sidething_device_core::config::{Config, EXAMPLE_NAME};
use sidething_device_core::hub::Hub;
use sidething_device_core::note;
use sidething_device_core::pomodoro::{Block, Pomodoro};

/// Names the config file when there is no path on the command line.
const CONFIG_ENV: &str = "SIDETHING_CONFIG";

/// The UI socket's address. Port 8765 is the one `protocol/PROTOCOL.md` gives
/// the UI link. Loopback only: the UI runs on the same device.
const LISTEN: &str = "127.0.0.1:8765";

/// The argument that names the folder of UI files.
const UI_ARG: &str = "--ui";

/// Names the folder of UI files when `--ui` is not given.
const UI_ENV: &str = "SIDETHING_UI";

/// The UI folder when nothing names one: right when run from the repo root.
const DEFAULT_UI: &str = "device/ui";

/// What the command line and the environment asked for.
#[derive(Debug)]
struct Options {
    /// The config file. `None` means the built-in copy of `config/example.toml`.
    config: Option<PathBuf>,
    /// The folder served as the UI.
    ui: PathBuf,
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
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        match arg.as_str() {
            UI_ARG => match rest.next() {
                Some(folder) => ui = Some(PathBuf::from(folder)),
                None => return Err(format!("{UI_ARG} needs a folder")),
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
    let loaded = match &options.config {
        Some(path) => Config::load(path),
        None => Config::example(),
    };
    let config = match loaded {
        Ok(config) => config,
        Err(problem) => return report(problem),
    };
    match &options.config {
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
    match runtime.block_on(run(config, options.ui)) {
        Ok(()) => ExitCode::SUCCESS,
        Err(problem) => report(problem),
    }
}

/// Serve until the process is stopped.
async fn run(config: Config, ui: PathBuf) -> Result<(), std::io::Error> {
    let clock = SystemClock::new();
    let pomodoro = Pomodoro::new(config.pomodoro, &clock)
        .map_err(|problem| std::io::Error::other(problem.to_string()))?;
    let hub = Hub::with_clock(pomodoro, Arc::new(clock));

    let listener = TcpListener::bind(LISTEN).await.map_err(|problem| {
        std::io::Error::other(format!("cannot listen on {LISTEN}: {problem}"))
    })?;
    if !ui.is_dir() {
        note!(
            "warning: {} is not a folder, so there is no UI to serve (use {UI_ARG})",
            ui.display()
        );
    }
    note!("serving {} and /ws on http://{LISTEN}", ui.display());

    let timer = {
        let hub = Arc::clone(&hub);
        tokio::spawn(async move { hub.run_ticks().await })
    };
    let served = axum::serve(listener, hub.router(ui)).await;
    timer.abort();
    served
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
    "usage: sidething-device-core [--ui <folder>] [config.toml]\n",
    "\n",
    "  config.toml    the config with the Pomodoro blocks. Without it,\n",
    "                 $SIDETHING_CONFIG, then the built-in config/example.toml\n",
    "  --ui <folder>  the UI files to serve. Without it, $SIDETHING_UI,\n",
    "                 then device/ui\n",
    "\n",
    "Serves the UI and its WebSocket (/ws) on http://127.0.0.1:8765.\n",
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
        ] {
            let problem = options_from(&args(&list), None, None).expect_err("a mistake");
            assert!(problem.contains(wanted), "{problem}");
        }
    }

    #[test]
    fn the_help_names_what_the_code_uses() {
        for name in [CONFIG_ENV, UI_ENV, UI_ARG, DEFAULT_UI, LISTEN] {
            assert!(HELP.contains(name), "{name} is missing from the help");
        }
    }
}
