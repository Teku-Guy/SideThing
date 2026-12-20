//! `sidething-agentw.exe`: the program Task Scheduler starts, without a window.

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
