//! Installing and removing the task.

use super::schtasks::{failed_to, refused, Schtasks};
use super::{definition, TASK_NAME, WINDOWLESS_NAME};
use std::fs::OpenOptions;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Waits for a program that was told to stop. False means it is still running.
pub type Wait<'a> = &'a mut dyn FnMut(&Path) -> bool;

/// Register the windowless agent in `folder` to start when `user` signs in, and
/// start it. Installing again replaces the task and the running copy.
///
/// `schtasks.exe` reads a definition only from a file, so one is written to
/// `xml_path` and deleted again.
pub fn install(
    folder: &Path,
    xml_path: &Path,
    user: &str,
    run: &mut dyn Schtasks,
    wait: Wait,
) -> io::Result<()> {
    let program = folder.join(WINDOWLESS_NAME);
    if !program.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            format!(
                "install needs {WINDOWLESS_NAME} in the same folder as itself, and {} has none",
                folder.display()
            ),
        ));
    }

    // Windows ignores a start while the old copy runs and still reports success,
    // so the old copy has to be gone first. Without one, /End fails harmlessly.
    let _ = run.run(&["/End", "/TN", TASK_NAME]);
    if !wait(&program) {
        return Err(still_running("install again"));
    }

    let document = definition::document(&program.display().to_string(), user);
    let _definition = DefinitionFile::write(xml_path, &document)?;
    let xml = xml_path.display().to_string();
    let create = ["/Create", "/F", "/TN", TASK_NAME, "/XML", &xml];
    ask(run, "register the task", &create)?;
    ask(run, "start the task", &["/Run", "/TN", TASK_NAME])
}

/// Stop the agent and remove its task. Having nothing to remove is a success.
/// Waits for the copy in `folder` to close, so its files can be replaced next.
pub fn uninstall(folder: &Path, run: &mut dyn Schtasks, wait: Wait) -> io::Result<()> {
    let (said, result) = run.run(&["/Query", "/TN", TASK_NAME]);
    if let Err(error) = result {
        // The reason comes in the language of Windows, so look in the full list.
        let (list, listed) = run.run(&["/Query", "/FO", "CSV", "/NH"]);
        if !refused(&said) && listed.is_ok() && !lists_the_task(&list) {
            return Ok(());
        }
        return Err(failed_to("look for the task", &said, &error));
    }
    // It may not be running, which is fine.
    let _ = run.run(&["/End", "/TN", TASK_NAME]);
    ask(run, "remove the task", &["/Delete", "/F", "/TN", TASK_NAME])?;
    if !wait(&folder.join(WINDOWLESS_NAME)) {
        return Err(still_running(
            "replace or delete its files; the task itself is removed",
        ));
    }
    Ok(())
}

/// A copy that the task did not start, which Task Scheduler cannot stop.
fn still_running(then: &str) -> io::Error {
    io::Error::other(format!(
        "{WINDOWLESS_NAME} is still running; close it in Task Manager, then {then}"
    ))
}

fn ask(run: &mut dyn Schtasks, doing: &str, args: &[&str]) -> io::Result<()> {
    let (said, result) = run.run(args);
    result.map_err(|error| failed_to(doing, &said, &error))
}

/// Whether a CSV task list names our task, which sits in the root folder.
fn lists_the_task(list: &str) -> bool {
    let name = format!("\"\\{TASK_NAME}\"");
    list.lines()
        .any(|line| line.trim_start().starts_with(&name))
}

/// Wait up to five seconds for `program` to close.
pub fn wait_until_closed(program: &Path) -> bool {
    for _ in 0..50 {
        if !is_running(program) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    !is_running(program)
}

/// Windows does not let a running program be opened for writing. Any other
/// failure, such as a folder that needs an administrator, does not mean it runs.
fn is_running(program: &Path) -> bool {
    const SHARING_VIOLATION: i32 = 32;
    let opened = OpenOptions::new().write(true).open(program);
    opened.is_err_and(|error| cfg!(windows) && error.raw_os_error() == Some(SHARING_VIOLATION))
}

/// The definition on its way to `schtasks.exe`, deleted when dropped because it
/// holds a user name.
struct DefinitionFile(PathBuf);

impl DefinitionFile {
    fn write(path: &Path, document: &[u8]) -> io::Result<DefinitionFile> {
        let failed = |error: io::Error| {
            let text = format!("could not write the task definition: {error}");
            io::Error::new(error.kind(), text)
        };
        // New, so a file somebody else left there is never used.
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path)
            .map_err(failed)?;
        // From here on it exists, so a failed write deletes it too.
        let definition = DefinitionFile(path.to_path_buf());
        let written = file.write_all(document);
        drop(file); // Windows deletes a file only once it is closed.
        written.map_err(failed)?;
        Ok(definition)
    }
}

impl Drop for DefinitionFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[cfg(test)]
mod tests;
