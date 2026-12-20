//! Installing and removing the task. These two commands are the only part of the
//! agent that asks Windows for something, and they finish long before anything is
//! served.
//!
//! Everything they ask goes through `schtasks.exe`, which sits behind
//! [`Schtasks`] so the tests can answer for Windows: what matters here is the
//! order of the asks and what each answer means. Nothing in the tests needs
//! Windows, administrator rights or a real Task Scheduler.

use super::schtasks::{failed_to, not_installed, Schtasks};
use super::{definition, TASK_NAME, WINDOWLESS_NAME};
use std::io;
use std::path::{Path, PathBuf};

/// Install registers the windowless agent sitting in `folder` as a task that
/// starts when `user` signs in, and then starts it.
///
/// The definition travels to `schtasks.exe` as a file at `xml_path`, because a
/// file is the only way that program will read one: install writes it there and
/// deletes it again on the way out, whatever the answer was.
///
/// Creating with `/F` replaces whatever task holds that name, so installing
/// twice — after building a new version, say — leaves one task pointing at the new
/// program rather than two tasks or none. What it does not do is stop a copy
/// already running, and the task allows only one copy at a time, so the start at
/// the end of install would be ignored while the old agent kept working and still
/// be reported as a success. Install therefore stops the task first.
pub fn install(
    folder: &Path,
    xml_path: &Path,
    user: &str,
    run: &mut dyn Schtasks,
) -> io::Result<()> {
    let windowless = folder.join(WINDOWLESS_NAME);
    if !windowless.is_file() {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            format!(
                "install needs {WINDOWLESS_NAME} in the same folder as itself, and {} has none",
                folder.display()
            ),
        ));
    }

    // Stop the copy a previous install left running. Its answer is not looked at,
    // because on a first install there is no task to end and schtasks.exe says so
    // in its own words.
    let _ = run.run(&["/End", "/TN", TASK_NAME]);

    let document = definition::document(&windowless.display().to_string(), user);
    let definition = DefinitionFile::write(xml_path, &document)?;

    let (said, result) = run.run(&[
        "/Create",
        "/F",
        "/TN",
        TASK_NAME,
        "/XML",
        &xml_path.display().to_string(),
    ]);
    if let Err(error) = result {
        return Err(failed_to("register the task", &said, &error));
    }

    let (said, result) = run.run(&["/Run", "/TN", TASK_NAME]);
    if let Err(error) = result {
        return Err(failed_to("start the task", &said, &error));
    }
    drop(definition);
    Ok(())
}

/// Uninstall stops the agent's task and removes it. There being nothing to remove
/// is the answer the caller wanted anyway — the task is not there — so that case
/// is success, not a failure to explain.
pub fn uninstall(run: &mut dyn Schtasks) -> io::Result<()> {
    let (said, result) = run.run(&["/Query", "/TN", TASK_NAME]);
    if let Err(error) = result {
        if not_installed(&said) {
            return Ok(());
        }
        return Err(failed_to("look for the task", &said, &error));
    }

    // Stop the agent before taking its task away, so it is not left running with
    // nothing left to start it. `/End` terminates the program where it stands: it
    // is not a request to close down nicely, so nothing here should promise a
    // clean close. Whether the agent happened to be running is not worth a
    // failure on the way to removing the task — if the removal goes wrong, that is
    // the failure worth reading, and it comes next.
    let _ = run.run(&["/End", "/TN", TASK_NAME]);

    let (said, result) = run.run(&["/Delete", "/F", "/TN", TASK_NAME]);
    if let Err(error) = result {
        return Err(failed_to("remove the task", &said, &error));
    }
    Ok(())
}

/// The definition file on its way to `schtasks.exe`. It goes away when this is
/// dropped, whatever install answered, because a definition nobody deletes sits in
/// the temp folder holding a user name.
///
/// It is created new rather than over a name already there, so a file planted in
/// the temp folder beforehand cannot be read back as our own definition. On
/// Windows that folder belongs to the person who ran install, which is whose
/// rights the file inherits; holding the rights down further would need the
/// `windows` crate, and this file is not worth a dependency.
struct DefinitionFile {
    path: PathBuf,
}

impl DefinitionFile {
    fn write(path: &Path, document: &[u8]) -> io::Result<DefinitionFile> {
        use std::io::Write;
        let could_not_write = |why: &io::Error| {
            io::Error::new(
                why.kind(),
                format!("install could not write the task definition for schtasks.exe: {why}"),
            )
        };
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path)
            .map_err(|error| could_not_write(&error))?;
        // The file exists from that line on, so the promise to delete it is
        // made now rather than after a write that might stop part way: half a
        // definition still holds a user name.
        let definition = DefinitionFile {
            path: path.to_path_buf(),
        };
        let wrote = file.write_all(document);
        // The handle goes back before the guard could take the file away,
        // because on Windows a file somebody is still writing to is not
        // freely gone: this drop is what makes the deletion real.
        drop(file);
        wrote.map_err(|why| could_not_write(&why))?;
        Ok(definition)
    }
}

impl Drop for DefinitionFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

#[cfg(test)]
mod tests;
