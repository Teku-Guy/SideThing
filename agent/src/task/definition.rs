//! The Task Scheduler definition that starts the agent when its user signs in.
//! It only writes the text; `install` is what hands it to `schtasks.exe`.
//!
//! The settings are these: start when this user signs in, with normal rights, a
//! check every five minutes that starts the agent again when it is not running,
//! one copy at a time, and no time limit. A check, rather than Task Scheduler's
//! own RestartOnFailure, because on the desktop rig the agent was ended, Windows
//! recorded its error exit code, and it was never started again: RestartOnFailure
//! stops after ten attempts and forgets everything at the next sign-in, whereas a
//! check keeps going whatever ended the agent. While the agent runs, the check is
//! the nothing that `IgnoreNew` makes it.

use crate::task::PRINCIPAL_ID;

/// The line a definition starts with, the way Task Scheduler's own exports do.
/// The bytes that follow really are UTF-16, so the label matches them.
const FIRST_LINE: &str = r#"<?xml version="1.0" encoding="UTF-16"?>"#;

/// The schema's namespace, which the Task element carries.
const NAMESPACE: &str = "http://schemas.microsoft.com/windows/2004/02/mit/task";

/// The schema version these settings all sit inside: the one Task Scheduler
/// writes itself.
const SCHEMA_VERSION: &str = "1.2";

/// The moment the five-minute checks count from. It is in the past so the checks
/// begin right after an install, with no signing out, and there is no Duration,
/// so they never stop.
const CHECKS_START_AT: &str = "2026-01-01T00:00:00";

/// The definition that starts `exe_path` when `user` signs in, as the bytes a
/// file handed to `schtasks.exe /Create /XML` has to hold: UTF-16 little endian
/// with the mark that says so.
///
/// The elements come in the order the schema lists them, because Windows reads a
/// definition in that order and turns down a file that puts them another way.
pub fn document(exe_path: &str, user: &str) -> Vec<u8> {
    let who = escape(user);
    let exe = escape(exe_path);
    let task = format!(
        r#"<Task version="{SCHEMA_VERSION}" xmlns="{NAMESPACE}">
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>{who}</UserId>
    </LogonTrigger>
    <TimeTrigger>
      <Enabled>true</Enabled>
      <StartBoundary>{CHECKS_START_AT}</StartBoundary>
      <Repetition>
        <Interval>PT5M</Interval>
      </Repetition>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="{PRINCIPAL_ID}">
      <UserId>{who}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
  </Settings>
  <Actions Context="{PRINCIPAL_ID}">
    <Exec>
      <Command>{exe}</Command>
    </Exec>
  </Actions>
</Task>"#
    );
    utf16_with_mark(&format!("{FIRST_LINE}\n{task}"))
}

/// Spell a value the way XML wants it, so a folder or a user name holding one of
/// these characters stays the one value it was rather than ending the element.
fn escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for character in value.chars() {
        match character {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            other => out.push(other),
        }
    }
    out
}

/// The text as UTF-16 little endian, led by the byte order mark that tells
/// Windows which way round the bytes are. Nothing here can carry a lone
/// surrogate: the text comes from Rust characters, which never hold one, and
/// `encode_utf16` writes the two halves of anything outside the basic plane.
fn utf16_with_mark(text: &str) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(2 + 2 * text.len());
    bytes.extend_from_slice(&[0xFF, 0xFE]);
    for character in text.encode_utf16() {
        bytes.extend_from_slice(&character.to_le_bytes());
    }
    bytes
}

#[cfg(test)]
mod tests {
    use super::document;
    use crate::task::PRINCIPAL_ID;
    use crate::testutil::{utf16_text, TaskFile};

    // A definition is only text: these tests run on any computer, and none of
    // them asks Task Scheduler anything. The path and the user below are
    // placeholders, so the tests say what the definition holds rather than what
    // happens to be on the machine running them.
    const TEST_EXE: &str = r"C:\Users\someone\AppData\Local\sidething-agent\sidething-agentw.exe";
    const TEST_USER: &str = "PC-NAME\\someone";
    const FIRST_LINE: &str = r#"<?xml version="1.0" encoding="UTF-16"?>"#;

    /// The last part of a path, whichever way round its separators go, so the
    /// same words read the same here and on Windows.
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

    /// Every setting Task Scheduler needs, read back from what the definition
    /// wrote. A name Windows does not use reads back as missing, not as the
    /// setting wanted, so this passes only on a file Task Scheduler would take.
    #[test]
    fn settings_read_back() {
        let task = TaskFile::read(&document(TEST_EXE, TEST_USER));

        let want: &[(&[&str], &str)] = &[
            (&["Actions", "Exec", "Command"], TEST_EXE),
            (&["Principals", "Principal", "UserId"], TEST_USER),
            (
                &["Principals", "Principal", "LogonType"],
                "InteractiveToken",
            ),
            (&["Principals", "Principal", "RunLevel"], "LeastPrivilege"),
            // A desktop has no battery anyway, and a laptop should not lose the
            // agent the moment it is unplugged or closes its lid.
            (&["Settings", "MultipleInstancesPolicy"], "IgnoreNew"),
            (&["Settings", "DisallowStartIfOnBatteries"], "false"),
            (&["Settings", "StopIfGoingOnBatteries"], "false"),
            // No limit: the default Windows applies is three days.
            (&["Settings", "ExecutionTimeLimit"], "PT0S"),
            (&["Triggers", "LogonTrigger", "Enabled"], "true"),
            (&["Triggers", "LogonTrigger", "UserId"], TEST_USER),
            (&["Triggers", "TimeTrigger", "Enabled"], "true"),
            (
                &["Triggers", "TimeTrigger", "Repetition", "Interval"],
                "PT5M",
            ),
            (
                &["Triggers", "TimeTrigger", "StartBoundary"],
                "2026-01-01T00:00:00",
            ),
        ];
        for (path, want) in want {
            assert_eq!(
                task.0.text_at(path),
                *want,
                "the definition's {path:?} is wrong"
            );
        }

        assert_eq!(task.version(), "1.2", "the wrong schema version");
        assert_eq!(
            task.0.attribute_at(&["Principals", "Principal"], "id"),
            PRINCIPAL_ID,
            "the principal is not the one the actions name"
        );
    }

    /// The check runs for good. A duration would stop it at some point and
    /// leave the agent down until the next sign-in, which is the failure this
    /// whole setting exists to catch.
    #[test]
    fn checks_never_stop() {
        let task = TaskFile::read(&document(TEST_EXE, TEST_USER));
        assert_eq!(
            task.check_duration(),
            "",
            "a Duration would stop the checks at some point and leave the agent \
             down until the next sign-in: the agent is meant to be always there"
        );
    }

    /// Restarting is left to the check rather than to Task Scheduler. On the
    /// desktop rig the agent was ended, Windows recorded its error exit code,
    /// and it was never started again — a RestartOnFailure would repeat that.
    #[test]
    fn restart_is_the_check_and_not_task_scheduler() {
        let task = TaskFile::read(&document(TEST_EXE, TEST_USER));
        assert_eq!(
            task.restart_on_failure(),
            (String::new(), String::new()),
            "Task Scheduler stops restarting after ten attempts and remembers \
             nothing after the next sign-in, whereas the check every few minutes \
             keeps going whatever ended the agent"
        );
    }

    /// Windows reads a definition in the order its schema lists the elements, so
    /// this checks the order of the text rather than the settings read back.
    #[test]
    fn elements_are_in_the_order_the_schema_lists() {
        let text = utf16_text(&document(TEST_EXE, TEST_USER)).expect("the bytes are not UTF-16");
        let mut last = 0;
        for tag in [
            "<Triggers>",
            "<LogonTrigger>",
            "<TimeTrigger>",
            "<Repetition>",
            "<Interval>",
            "<Principals>",
            "<Actions ",
            "<Exec>",
            "<Command>",
        ] {
            let at = text
                .find(tag)
                .unwrap_or_else(|| panic!("the definition has no {tag}"));
            assert!(
                at > last,
                "{tag} comes before what the schema puts it after"
            );
            last = at;
        }
    }

    /// Task Scheduler matches the actions to the principal by these two names.
    /// A definition that disagrees between them is turned down, which only shows
    /// up when a real install fails.
    #[test]
    fn the_action_points_at_the_principal() {
        let task = TaskFile::read(&document(TEST_EXE, TEST_USER));
        assert_eq!(
            task.actions_context(),
            task.principal_id(),
            "the actions name {}, the principal is {}",
            task.actions_context(),
            task.principal_id()
        );
    }

    /// What the task starts, and who it starts as: the windowless program in the
    /// folder that was installed, and the person installing it rather than
    /// whoever runs the tests.
    #[test]
    fn the_task_starts_the_windowless_program_of_that_folder() {
        let task = TaskFile::read(&document(TEST_EXE, TEST_USER));

        let command = task.command();
        assert_eq!(
            file_name(&command),
            "sidething-agentw.exe",
            "the task starts {command}, and a console program started at sign-in \
             would leave a window on the desktop all day"
        );
        assert_eq!(
            folder_of(&command),
            folder_of(TEST_EXE),
            "the task starts a program from {}, not from the folder being installed",
            folder_of(&command)
        );

        assert_eq!(task.principal_user(), TEST_USER, "wrong sign-in");
        assert_eq!(task.logon_user(), TEST_USER, "wrong sign-in");
    }

    /// The first thing Windows looks at is the mark that says which way round the
    /// bytes are, and a file it cannot read is turned down without a clear
    /// reason, so a definition that cannot be decoded back is caught here.
    #[test]
    fn bytes_are_utf16_little_endian_with_a_mark() {
        let bytes = document(TEST_EXE, TEST_USER);
        assert_eq!(
            &bytes[..2],
            &[0xFF, 0xFE],
            "the definition does not start with the UTF-16 little endian mark"
        );
        let text = utf16_text(&bytes).expect("the bytes after the mark are not UTF-16");
        assert!(
            text.starts_with(FIRST_LINE),
            "the definition does not start with the XML line: {text}"
        );
    }

    /// A path or a user name with a character XML takes for itself has to come
    /// out as the one value Task Scheduler was told to start, not as three, and
    /// must not end the element early.
    #[test]
    fn a_value_needing_escaping_stays_one_value() {
        let tricky = r"C:\somewhere\strange & <name>\sidething-agentw.exe";
        let user = "PC-NAME\\some&one";
        let task = TaskFile::read(&document(tricky, user));
        assert_eq!(task.command(), tricky, "the path did not survive the write");
        assert_eq!(task.principal_user(), user, "the user did not survive");
    }
}
