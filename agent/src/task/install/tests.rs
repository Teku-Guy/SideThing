//! The tests' stand-in for `schtasks.exe`, and the six ported tests for install
//! and uninstall.

use super::{install, uninstall, wait_until_closed};
use crate::task::schtasks::Schtasks;
use crate::task::WINDOWLESS_NAME;
use crate::testutil::{TaskFile, TempDir};
use std::collections::HashMap;
use std::io;
use std::path::Path;

/// The name a person sees in Task Scheduler. It is spelled out here rather than
/// read from the code, so a change to it lands as a failure that names the
/// command that lost the task behind it.
const WANT_TASK_NAME: &str = "Side Thing agent";

/// The person install was typed as. A definition is only text, so this stays a
/// placeholder rather than whoever runs the tests.
const TEST_USER: &str = r"PC-NAME\someone";

/// What Windows prints for a task that is not in its list, and for a file it was
/// pointed at and cannot find.
const CANNOT_FIND_FILE: &str = "ERROR: The system cannot find the file specified.";

/// Install registers the windowless agent in the folder it was given, and then
/// starts that task.
#[test]
fn install_registers_and_starts() {
    let folder = windowless_folder();
    let xml = TempDir::new("xml");
    let mut fake = FakeSchtasks::new();

    install_from(folder.path(), &xml, &mut fake);

    fake.expect_calls(3);
    // Stopping comes first, before the task is even written down. A first install
    // has nothing to stop, and install does not care.
    let stop = fake.expect_call(0, "end");
    assert_eq!(
        stop.value("tn"),
        WANT_TASK_NAME,
        "the task stopped is not the agent's"
    );
    let create = fake.expect_call(1, "create");
    assert_eq!(create.value("tn"), WANT_TASK_NAME, "wrong task name");
    assert_ne!(
        create.value("xml"),
        "",
        "create was given no definition file to read:{}",
        fake.log()
    );
    let start = fake.expect_call(2, "run");
    assert_eq!(
        start.value("tn"),
        WANT_TASK_NAME,
        "install starts what it just registered"
    );

    // What Windows is told to run is the windowless agent from the folder install
    // was given: not the program being typed at, and not one found somewhere
    // else. Reading the definition back also proves the file `schtasks.exe` was
    // pointed at really held it — the fake reads the file while the call runs,
    // and refuses the call if it is not there.
    let stored = fake.definition(WANT_TASK_NAME);
    let command = stored.command();
    assert_eq!(
        file_name(&command),
        WINDOWLESS_NAME,
        "the task runs {command}, and the windowless agent is what something \
         started at sign-in needs"
    );
    assert_eq!(
        folder_of(&command),
        folder.path().display().to_string(),
        "the task runs a program that is not in the folder it was installed from"
    );

    // The person comes through as well: the definition starts the task at one
    // particular sign-in, and install is what hands over whoever typed it.
    assert_eq!(
        stored.principal_user(),
        TEST_USER,
        "the principal names someone other than the person who ran install"
    );
    assert_eq!(
        stored.logon_user(),
        TEST_USER,
        "the trigger names someone other than the person who ran install"
    );
    assert_eq!(
        folder_of(&fake.running_program()),
        folder.path().display().to_string(),
        "the copy left running does not come from the folder that was installed"
    );
}

/// "Running it twice leaves one task", and the harder half of installing twice:
/// afterwards the old copy is off and the new one running. The fake refuses to
/// create over a name that is taken unless the call says to replace it, and, like
/// Windows, ignores a start while a copy of that task is already running. Each
/// install comes from its own folder, so an install that left the first task
/// alone, added a second task, or left the first copy running all fail here.
#[test]
fn install_twice_replaces_task() {
    let mut fake = FakeSchtasks::new();
    let first = windowless_folder();
    let second = windowless_folder();
    let xml = TempDir::new("xml-twice");

    install_from(first.path(), &xml, &mut fake);
    install_from(second.path(), &xml, &mut fake);

    assert_eq!(
        fake.names().len(),
        1,
        "Task Scheduler holds {} task(s) ({}) after two installs, want one",
        fake.names().len(),
        fake.names().join(", ")
    );
    // The one task must be the new one, not the old one left where it was.
    let command = fake.definition(WANT_TASK_NAME).command();
    assert_eq!(
        folder_of(&command),
        second.path().display().to_string(),
        "the task still runs the program installed first"
    );
    // And the task being right is not enough: a copy of the old one could still
    // be working, because Windows ignores a start while one is running and says
    // nothing worse than "attempted". Install has to stop the old copy itself.
    assert_eq!(
        fake.running_name(),
        WANT_TASK_NAME,
        "after two installs nothing of the new task is running"
    );
    assert_eq!(
        folder_of(&fake.running_program()),
        second.path().display().to_string(),
        "install wrote the new task but the old copy is still on the desktop, and \
         Windows will not start a second one"
    );
}

/// A folder with the program being typed at but not the windowless one has to
/// come with a clear message, and Windows must not be asked for anything.
#[test]
fn install_needs_the_windowless_agent() {
    let folder = TempDir::new("no-windowless"); // a folder with no windowless agent
    let xml = TempDir::new("xml-missing");
    let mut fake = FakeSchtasks::new();

    let error = install(
        folder.path(),
        &xml.join("task.xml"),
        TEST_USER,
        &mut fake,
        &mut closed,
    );
    match error {
        Ok(()) => panic!("install into a folder with no windowless agent said nothing; it should say what is missing"),
        Err(error) => {
            let said = error.to_string();
            assert!(
                said.contains(WINDOWLESS_NAME),
                "install's answer is {said:?}: it has to name {WINDOWLESS_NAME} as what is missing"
            );
        }
    }
    fake.expect_calls(0);
}

/// "It succeeds if there is nothing to remove". The fake answers the look-up the
/// way `schtasks.exe` answers one for a task it does not hold, so the only thing
/// left to get right is to treat that as the job already being done.
#[test]
fn uninstall_with_nothing_installed() {
    let mut fake = FakeSchtasks::new();

    if let Err(error) = uninstall(Path::new("gone"), &mut fake, &mut closed) {
        panic!("uninstall with nothing installed: {error}");
    }

    // Only two questions: is it there, and is it in the full list.
    fake.expect_calls(2);
    let query = fake.expect_call(0, "query");
    assert_eq!(query.value("tn"), WANT_TASK_NAME, "wrong task looked for");
    fake.expect_call(1, "query");
}

/// With a task installed, uninstall stops it and then removes it, so it is
/// really gone.
#[test]
fn uninstall_stops_and_removes() {
    let mut fake = FakeSchtasks::new();
    let folder = windowless_folder();
    let xml = TempDir::new("xml-uninstall");
    install_from(folder.path(), &xml, &mut fake);
    fake.calls.clear(); // forget the install: below is only what uninstall asked for

    if let Err(error) = uninstall(folder.path(), &mut fake, &mut closed) {
        panic!("uninstall: {error}");
    }

    fake.expect_calls(3);
    let look = fake.expect_call(0, "query");
    assert_eq!(look.value("tn"), WANT_TASK_NAME, "wrong task looked for");
    let stop = fake.expect_call(1, "end");
    assert_eq!(stop.value("tn"), WANT_TASK_NAME, "wrong task stopped");
    let remove = fake.expect_call(2, "delete");
    assert!(
        remove.has("f"),
        "delete was asked without /F: schtasks.exe stops and asks a question \
         nobody is there to answer, so the task stays behind"
    );
    assert!(
        fake.names().is_empty(),
        "Task Scheduler still holds {} after uninstall",
        fake.names().join(", ")
    );
}

/// Whether Windows lets a normal signed-in person register a task is not known
/// in advance, so when it refuses, the answer has to say so and say what to do,
/// rather than repeat a line about access.
#[test]
fn refused_install_explains_the_administrator_run() {
    let folder = windowless_folder();
    let xml = TempDir::new("xml-refused");
    let mut fake = FakeSchtasks::new();
    fake.deny = Some("ERROR: Access is denied.".to_string());

    let error = match install(
        folder.path(),
        &xml.join("task.xml"),
        TEST_USER,
        &mut fake,
        &mut closed,
    ) {
        Ok(()) => panic!("install said nothing while Windows refused it"),
        Err(error) => error.to_string().to_lowercase(),
    };
    assert!(
        error.contains("administrator"),
        "install's answer is {error:?}: it has to say this must be run once as an \
         administrator"
    );
    assert!(
        error.contains("access is denied"),
        "install's answer is {error:?}: it has to pass on what Windows said"
    );

    // Stopping is tried, because install always tries it; registering is where it
    // ran into Windows, so the task is never started.
    fake.expect_calls(2);
    // And the definition file is gone with the failure: it holds a user name,
    // and nobody is left to delete it. A half-written file counts as much as a
    // finished one, because write_all can stop part way through.
    assert!(
        !xml.join("task.xml").exists(),
        "a refused install left its definition behind at {}",
        xml.join("task.xml").display()
    );
}

/// The same answers from a Windows in another language: only the list decides.
#[test]
fn uninstall_does_not_depend_on_the_language_of_windows() {
    let mut fake = FakeSchtasks::new();
    fake.cannot_find = "FEHLER: Das System kann die angegebene Datei nicht finden.";
    uninstall(Path::new("gone"), &mut fake, &mut closed).expect("nothing is installed");

    // The look-up fails, but the list still has the task: that is a failure.
    fake.tasks.insert(WANT_TASK_NAME.to_string(), vec![]);
    fake.hide_look_up = true;
    let error = uninstall(Path::new("gone"), &mut fake, &mut closed).unwrap_err();
    assert!(error.to_string().contains("FEHLER"), "{error}");
}

/// Without the rights to see the task, uninstall must not say it is gone.
#[test]
fn uninstall_without_the_rights_is_not_a_success() {
    let mut fake = FakeSchtasks::new();
    fake.cannot_find = "ERROR: Access is denied.";
    let error = uninstall(Path::new("gone"), &mut fake, &mut closed).unwrap_err();
    assert!(
        error.to_string().contains("same Windows account"),
        "{error}"
    );
}

/// Windows ignores a start while the old copy is closing, so install gives up
/// before it registers anything.
#[test]
fn install_stops_while_the_old_copy_is_still_running() {
    let folder = windowless_folder();
    let xml = TempDir::new("xml-busy");
    let mut fake = FakeSchtasks::new();
    let mut asked = vec![];
    let mut busy = |program: &Path| {
        asked.push(program.to_path_buf());
        false
    };
    let xml_path = xml.join("task.xml");
    let error = install(folder.path(), &xml_path, TEST_USER, &mut fake, &mut busy).unwrap_err();
    assert!(error.to_string().contains("still running"), "{error}");
    assert_eq!(asked, [folder.join(WINDOWLESS_NAME)]);
    fake.expect_calls(1);
    fake.expect_call(0, "end");
}

/// The task is gone, but a copy started by hand is not: uninstall has to say so.
#[test]
fn uninstall_says_when_a_copy_is_still_running() {
    let mut fake = FakeSchtasks::new();
    let folder = windowless_folder();
    let xml = TempDir::new("xml-by-hand");
    install_from(folder.path(), &xml, &mut fake);

    let error = uninstall(folder.path(), &mut fake, &mut |_| false).unwrap_err();
    assert!(error.to_string().contains("still running"), "{error}");
    assert!(fake.names().is_empty(), "the task has to be gone anyway");
}

/// A file nobody runs, and a file that is not there, are not waited for.
#[test]
fn a_program_that_is_not_running_needs_no_wait() {
    let folder = windowless_folder();
    let start = std::time::Instant::now();
    assert!(wait_until_closed(&folder.join(WINDOWLESS_NAME)));
    assert!(wait_until_closed(&folder.join("missing.exe")));
    assert!(start.elapsed().as_secs() < 1);
}

/// The stand-in for waiting: the old copy closed at once.
fn closed(_program: &Path) -> bool {
    true
}

/// Run install with its definition file inside a temp folder of its own, and fail
/// the test if it answers an error. The file has to be gone afterwards as well: a
/// definition left in the temp folder holds a user name for anyone to read.
fn install_from(folder: &Path, xml: &TempDir, run: &mut dyn Schtasks) {
    let xml_path = xml.join("task.xml");
    if let Err(error) = install(folder, &xml_path, TEST_USER, run, &mut closed) {
        panic!("install from {}: {error}", folder.display());
    }
    assert!(
        !xml_path.exists(),
        "install left the task definition behind at {}",
        xml_path.display()
    );
}

/// A folder that holds a windowless agent, as the real folder does once both
/// programs are built. The file is empty: install only looks for it, and the fake
/// only writes down what it would be running. The folder goes when the test that
/// asked for one is done with it.
fn windowless_folder() -> TempDir {
    let folder = TempDir::new("install-folder");
    std::fs::write(folder.join(WINDOWLESS_NAME), [])
        .expect("the temp folder could not hold a file");
    folder
}

/// The last part of a path, whichever way round its separators go.
fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

/// The folder a path sits in, same as above.
fn folder_of(path: &str) -> &str {
    match path.rfind(['/', '\\']) {
        Some(at) => &path[..at],
        None => "",
    }
}

/// Stands in for `schtasks.exe`. Its answers are the ones the real program gives,
/// because they are the ones install and uninstall have to handle: a task that is
/// not in the list cannot be looked up, started, stopped or removed, creating over
/// a name that is taken needs `/F`, deleting needs `/F` or it stops to ask, and a
/// definition file that is not there is not read. It also keeps the two things
/// Task Scheduler keeps apart: the task it holds, and the copy it has running.
/// `deny` makes every call fail with what Windows prints to someone without the
/// rights.
struct FakeSchtasks {
    tasks: HashMap<String, Vec<u8>>, // task name -> the definition it was created from
    calls: Vec<Call>,                // every call, in the order it came
    deny: Option<String>,            // when set, the one answer every call gets
    started: Option<StartedCopy>,    // the copy Task Scheduler has running, if any
    cannot_find: &'static str,       // what Windows prints for a task it does not have
    hide_look_up: bool,              // the look-up by name fails although the task is there
}

/// The copy Windows has running: which task was started, and what that task held
/// at the time. Windows keeps running what it started, so a task replaced
/// afterwards says nothing about the copy already on the desktop.
struct StartedCopy {
    task: String,
    definition: Vec<u8>,
}

/// One call, split the way `schtasks.exe` splits it.
struct Call {
    verb: String,                   // the command, lower case and without its slash
    flags: HashMap<String, String>, // a switch holds "true"; /TN and /XML hold their value
    args: Vec<String>,              // as it was called, for failure messages
}

impl Call {
    /// What a flag was given, or "" when it was not there.
    fn value(&self, flag: &str) -> &str {
        self.flags.get(flag).map(String::as_str).unwrap_or("")
    }

    /// A switch that carries no value.
    fn has(&self, flag: &str) -> bool {
        self.value(flag) == "true"
    }
}

impl FakeSchtasks {
    fn new() -> FakeSchtasks {
        FakeSchtasks {
            tasks: HashMap::new(),
            calls: vec![],
            deny: None,
            started: None,
            cannot_find: CANNOT_FIND_FILE,
            hide_look_up: false,
        }
    }

    /// Fail unless `schtasks.exe` was called exactly `count` times.
    fn expect_calls(&self, count: usize) {
        assert_eq!(
            self.calls.len(),
            count,
            "schtasks.exe was called {} time(s), want {count}:{}",
            self.calls.len(),
            self.log()
        );
    }

    /// One call, and fail unless it is the verb wanted.
    fn expect_call(&self, index: usize, verb: &str) -> &Call {
        assert!(
            index < self.calls.len(),
            "schtasks.exe was never called {verb}:{}",
            self.log()
        );
        let call = &self.calls[index];
        assert_eq!(
            call.verb,
            verb,
            "schtasks.exe call {index} is {}, want {verb}:{}",
            call.verb,
            self.log()
        );
        call
    }

    /// Read back what a task holds now, the same way the definition tests read
    /// back what the definition writes: UTF-16 bytes first, then the XML inside.
    fn definition(&self, name: &str) -> TaskFile {
        let definition = self.tasks.get(name).unwrap_or_else(|| {
            panic!(
                "schtasks.exe was never told to create {name:?}; it holds {}",
                names_text(&self.names())
            )
        });
        TaskFile::read(definition)
    }

    /// The task Windows has running, or "" when nothing does.
    fn running_name(&self) -> &str {
        match &self.started {
            Some(started) => &started.task,
            None => "",
        }
    }

    /// The program of the running copy, so its path says which install is the one
    /// on the desktop.
    fn running_program(&self) -> String {
        let started = self
            .started
            .as_ref()
            .expect("nothing is running in Task Scheduler");
        TaskFile::read(&started.definition).command()
    }

    /// What Task Scheduler holds, for a message.
    fn names(&self) -> Vec<String> {
        let mut names: Vec<String> = self.tasks.keys().cloned().collect();
        names.sort();
        names
    }

    /// Every call so far, one per line, for a failure message.
    fn log(&self) -> String {
        self.calls
            .iter()
            .map(|call| format!("\n  schtasks.exe {}", call.args.join(" ")))
            .collect()
    }
}

impl Schtasks for FakeSchtasks {
    fn run(&mut self, args: &[&str]) -> (String, io::Result<()>) {
        let call = parse_call(args);
        self.calls.push(call);
        let call = self.calls.last().expect("the call was just recorded");

        if let Some(denied) = &self.deny {
            return (denied.clone(), Err(exit_status()));
        }

        let name = call.value("tn").to_string();
        let held = self.tasks.contains_key(&name);
        match call.verb.as_str() {
            "create" => {
                if held && !call.has("f") {
                    return (
                        "ERROR: The task name is already in use.".to_string(),
                        Err(exit_status()),
                    );
                }
                // Windows reads the definition from the file, so the file has to
                // be there when the call comes: this is also what proves install
                // wrote it.
                let definition = match std::fs::read(call.value("xml")) {
                    Ok(definition) => definition,
                    Err(_) => return (CANNOT_FIND_FILE.to_string(), Err(exit_status())),
                };
                // Replacing the task leaves a copy already running alone: Windows
                // stops nothing here, and says nothing about it.
                self.tasks.insert(name.clone(), definition);
                (
                    format!("SUCCESS: The task \"{name}\" has been successfully created."),
                    Ok(()),
                )
            }
            "query" if name.is_empty() => {
                let mut list = "\"\\Another task\",\"N/A\",\"Ready\"\r\n".to_string();
                for name in self.names() {
                    list.push_str(&format!("\"\\{name}\",\"N/A\",\"Running\"\r\n"));
                }
                (list, Ok(()))
            }
            "query" => {
                if !held || self.hide_look_up {
                    return (self.cannot_find.to_string(), Err(exit_status()));
                }
                (format!("TaskName:     {name}"), Ok(()))
            }
            "run" => {
                if !held {
                    return (CANNOT_FIND_FILE.to_string(), Err(exit_status()));
                }
                // The task allows one copy at a time, so while one runs Windows
                // starts nothing — and still calls that a success. Anyone who
                // reads this answer as "started" is wrong.
                if self.running_name() == name {
                    return ("WARNING: The task is already running.".to_string(), Ok(()));
                }
                let definition = self.tasks.get(&name).expect("the task was held").clone();
                self.started = Some(StartedCopy {
                    task: name.clone(),
                    definition,
                });
                (
                    format!("SUCCESS: Attempted to run the scheduled task \"{name}\"."),
                    Ok(()),
                )
            }
            "end" => {
                if !held {
                    return (CANNOT_FIND_FILE.to_string(), Err(exit_status()));
                }
                if self.running_name() == name {
                    self.started = None;
                }
                (
                    format!("SUCCESS: The scheduled task \"{name}\" has been terminated."),
                    Ok(()),
                )
            }
            "delete" => {
                if !held {
                    return (CANNOT_FIND_FILE.to_string(), Err(exit_status()));
                }
                if !call.has("f") {
                    // Without /F schtasks.exe asks "Are you sure?" first. Nobody
                    // is there to answer, so nothing goes.
                    return (
                        "ERROR: The operation was cancelled by the user.".to_string(),
                        Err(exit_status()),
                    );
                }
                self.tasks.remove(&name);
                if self.running_name() == name {
                    self.started = None;
                }
                (
                    format!("SUCCESS: The scheduled task \"{name}\" was successfully deleted."),
                    Ok(()),
                )
            }
            other => (
                format!("ERROR: The parameter is incorrect: {other}"),
                Err(exit_status()),
            ),
        }
    }
}

/// What `std::process` reports for a program that ended badly.
fn exit_status() -> io::Error {
    io::Error::other("the program ended badly")
}

/// Split an argument list the way `schtasks.exe` reads it: the verb first, then
/// the flags, where `/TN` and `/XML` carry the value that follows them and the
/// rest are switches on their own. Keys are lower case, and so is the verb,
/// because schtasks takes `/tn` and `/create` as readily as `/TN` and `/Create`.
fn parse_call(args: &[&str]) -> Call {
    let mut verb = String::new();
    if let Some(first) = args.first() {
        verb = first.trim_start_matches('/').to_lowercase();
    }
    let mut flags = HashMap::new();
    let mut index = 1;
    while index < args.len() {
        let flag = args[index].trim_start_matches('/').to_lowercase();
        let mut value = "true".to_string();
        if (flag == "tn" || flag == "xml") && index + 1 < args.len() {
            value = args[index + 1].to_string();
            index += 1;
        }
        flags.insert(flag, value);
        index += 1;
    }
    Call {
        verb,
        flags,
        args: args.iter().map(|arg| arg.to_string()).collect(),
    }
}

/// A list of task names that reads as a sentence when empty.
fn names_text(names: &[String]) -> String {
    if names.is_empty() {
        return "nothing".to_string();
    }
    names.join(", ")
}
