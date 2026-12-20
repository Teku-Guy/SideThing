//! `side-agent.exe`: the agent itself, started by Task Scheduler. It has no window.

#![windows_subsystem = "windows"]

use sidething_agent::command::serve;
use std::process::ExitCode;

fn main() -> ExitCode {
    // Commands belong to side-agent-setup.exe, which can show an answer.
    if std::env::args().len() > 1 {
        return ExitCode::FAILURE;
    }
    serve(false)
}
