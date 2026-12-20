//! Side Thing agent. See SPEC.md.
//!
//! The two programs share this library: `sidething-agent.exe` is the one a
//! person types commands at, and `sidething-agentw.exe`, which has no window,
//! is the one Task Scheduler starts at sign-in. The scaffold modules below
//! define the shapes to fill in, feature by feature.

pub mod actions;
pub mod command;
pub mod engines;
pub mod logfile;
pub mod media;
pub mod power;
pub mod stats;
pub mod task;

#[cfg(test)]
mod testutil;
