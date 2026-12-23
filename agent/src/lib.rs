//! Side Thing agent. See SPEC.md.
//!
//! Two programs share this library: `side-agent.exe` runs in the background, and
//! `side-agent-setup.exe` installs and removes it. The scaffold modules below
//! define the shapes to fill in, feature by feature.

pub mod actions;
pub mod clock;
pub mod command;
pub mod config;
pub mod engines;
pub mod logfile;
pub mod media;
pub mod power;
pub mod server;
pub mod stats;
pub mod task;

#[cfg(test)]
mod testutil;
