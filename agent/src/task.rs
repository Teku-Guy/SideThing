//! Starting the agent with Windows through Task Scheduler.

pub mod definition;
pub mod install;
pub mod schtasks;

/// The actions in the definition name the principal by this.
pub(crate) const PRINCIPAL_ID: &str = "Author";

/// The name the task is registered, looked up and removed under.
pub const TASK_NAME: &str = "Side Thing agent";

/// The program the task starts. It has no window, so nothing stays on the desktop.
pub(crate) const WINDOWLESS_NAME: &str = "sidething-agentw.exe";
