//! Starting the agent with Windows: the Task Scheduler definition that says
//! when it runs, and installing and removing that task.
//!
//! Windows reads a definition in the order its schema lists the elements and
//! turns down a file that puts them another way, so the settings below are
//! written in that order and the tests read them back rather than searching the
//! text for them.

pub mod definition;
pub mod install;
pub mod schtasks;

/// The `id` of the principal, and the `Context` the actions name. Task Scheduler
/// matches the two, so they are spelled once here and the tests insist the
/// definition agrees with itself.
pub(crate) const PRINCIPAL_ID: &str = "Author";

/// The name the task is registered under. It is spelled here, rather than in the
/// install and the uninstall each, because the two drifting apart would leave a
/// task running that nothing could remove by name.
pub const TASK_NAME: &str = "Side Thing agent";

/// The program the task starts: the agent built without a window. The one a
/// person types commands at opens a console, and a console started at sign-in
/// would sit on the desktop all day. It sits in the same folder as the other
/// program, which is what makes "install this folder" one step.
pub(crate) const WINDOWLESS_NAME: &str = "sidething-agentw.exe";
