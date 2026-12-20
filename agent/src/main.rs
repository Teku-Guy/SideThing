//! `sidething-agent.exe`: the program to type commands at.

use sidething_agent::command::dispatch;
use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if dispatch(&args, true) == 0 {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}
