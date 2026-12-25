//! Side Thing device core: the hub on the Car Thing. It owns the Pomodoro,
//! serves the UI files and the UI WebSocket, and keeps a link to each agent. See
//! `SPEC.md` in this folder.
//!
//! - [`pomodoro`]: the timer state machine. No I/O.
//! - [`clock`]: the only way this crate reads the time, so tests can fake it.
//! - [`config`]: reads the Pomodoro blocks and the agents from the TOML config.
//! - [`hub`]: the HTTP server, the `/ws` socket and frame handling.
//! - [`agent`]: the link to one agent: login, pairing, reconnecting.
//! - [`tokens`]: the file that holds the token of each paired agent.
//! - [`timefile`]: the file that holds the last time a PC told the core.
//! - `src/main.rs`: command line, the real clock and the one-second tick.

#![warn(missing_docs)]

pub mod agent;
pub mod clock;
pub mod config;
pub mod hub;
pub mod pomodoro;
pub mod timefile;
pub mod tokens;

/// Write one log line to stdout and flush it, so the service log is current.
/// A line that cannot be written is dropped: logging never stops the device.
#[macro_export]
macro_rules! note {
    ($($line:tt)*) => {{
        use std::io::Write as _;
        let _ = writeln!(std::io::stdout(), $($line)*);
        let _ = std::io::stdout().flush();
    }};
}
