//! `sidething-agentw.exe` — the agent Task Scheduler starts at sign-in. See SPEC.md.
//!
//! No window, so nothing printed has anywhere to be read: the same library is
//! asked not to report to a console. Everything it writes goes to the log file
//! instead, which is why it has one. This is the program the task points at, and
//! it has to sit in the folder `install` was typed in.

#![windows_subsystem = "windows"]

use sidething_agent::command::dispatch;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if dispatch(&args, false) == 0 {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
