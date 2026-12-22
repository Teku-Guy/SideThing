//! Side Thing device core: the hub on the Car Thing. It owns the Pomodoro and
//! serves the UI files and the UI WebSocket. See `SPEC.md` in this folder.
//!
//! - [`pomodoro`]: the timer state machine. No I/O.
//! - [`clock`]: the only way this crate reads the time, so tests can fake it.
//! - [`config`]: reads the Pomodoro blocks from the TOML config.
//! - [`hub`]: the HTTP server, the `/ws` socket and frame handling.
//! - `src/main.rs`: command line, the real clock and the one-second tick.

#![warn(missing_docs)]

pub mod clock;
pub mod config;
pub mod hub;
pub mod pomodoro;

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
