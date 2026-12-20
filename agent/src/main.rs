//! `sidething-agent.exe` — the program a person types commands at. See SPEC.md.
//!
//! All the work is in the library. This says only two things: that a line
//! printed here has somewhere to be read, and what Windows is told about how the
//! command went. The windowless program beside it says the same with the first
//! of those taken away.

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
