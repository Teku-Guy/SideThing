//! What the two programs do when they are typed at, and what they do when they
//! are not. Tests first, as everywhere: these three commands and the log path
//! are the whole surface Windows sees.

use super::{
    dispatch, install_folder, log_path, open_log, parse, run, Command, LOG_MAX_BYTES, VERSION,
};
use crate::testutil::TempDir;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};

#[test]
fn the_three_commands_and_nothing_at_all() {
    let cases: &[(&str, Option<Command>)] = &[
        ("install", Some(Command::Install)),
        ("uninstall", Some(Command::Uninstall)),
        ("version", Some(Command::Version)),
    ];
    for (name, want) in cases {
        match (parse(name), want) {
            (Ok(got), Some(want)) => assert_eq!(&got, want, "{name} is the wrong command"),
            (Ok(_), None) => panic!("{name} should not be a command at all"),
            (Err(message), _) => panic!("{name} was turned down: {message}"),
        }
    }
}

/// Someone who mistypes has to be told what the program does take, in the
/// message that comes back, because that is all they get.
#[test]
fn an_unknown_command_lists_the_ones_there_are() {
    let message = match parse("intall") {
        Ok(command) => panic!("install mistyped as 'intall' was taken as {command:?}"),
        Err(message) => message,
    };
    for word in ["install", "uninstall", "version", "nothing"] {
        assert!(
            message.contains(word),
            "the message for a bad command is {message:?} and does not mention {word}"
        );
    }
    assert!(
        message.contains("intall"),
        "the message has to name what was actually typed: {message:?}"
    );
}

/// `version` is what a script reads, so it is the version and nothing else. It
/// is also the one command that asks nothing of Windows, which is why it is the
/// one answered here rather than through a fake.
#[test]
fn the_version_is_the_version() {
    match run(Command::Version) {
        Ok(said) => assert_eq!(said, VERSION, "version printed {said}"),
        Err(error) => panic!("version failed: {error}"),
    }
}

/// The log lives under the person's own application-data folder, in a folder of
/// the agent's own, and nothing else about the path is invented here.
#[test]
fn the_log_is_under_the_application_data_folder() {
    let path = log_path(Path::new(r"C:\Users\someone\AppData\Local"));
    let want = PathBuf::from(r"C:\Users\someone\AppData\Local")
        .join("sidething-agent")
        .join("agent.log");
    assert_eq!(path, want, "the log is at the wrong path");
    assert_eq!(
        path.file_name()
            .map(OsStr::to_string_lossy)
            .unwrap_or_default(),
        "agent.log",
        "the log file needs a name Windows will not mind"
    );
}

/// The limit is 256 KB, and one `.old` on top of it: that is a readable log
/// without the agent filling a drive over a year.
#[test]
fn the_log_is_capped_at_two_hundred_and_fifty_six_kilobytes() {
    assert_eq!(LOG_MAX_BYTES, 256 * 1024, "the log limit changed");
}

/// Without an application-data folder there is nowhere to write, and with a
/// folder that cannot hold the file there is nowhere either. Neither is a reason
/// to stop the agent — that is the caller's job — so the answer is "no log", not
/// an error.
#[test]
fn a_log_that_cannot_be_opened_is_no_log_rather_than_a_failure() {
    assert!(
        open_log(None).is_none(),
        "with no application-data folder there is nowhere to log"
    );
    assert!(
        open_log(Some(OsStr::new(""))).is_none(),
        "an empty application-data folder is not a folder"
    );

    // A folder is a folder: the file appears under it, and it is the capped one.
    let folder = TempDir::new("log-here");
    let log = open_log(Some(folder.path().as_os_str())).expect("the agent should have a log here");
    assert_eq!(
        log.max_bytes(),
        LOG_MAX_BYTES,
        "the log is not capped at the limit"
    );
    assert!(
        folder.join("sidething-agent").join("agent.log").is_file(),
        "the log was not opened under the application-data folder"
    );
}

/// Install works out the folder to register from the program it was called as,
/// so the answer cannot name a folder the caller did not run it from.
#[test]
fn install_takes_the_folder_of_the_program_being_typed_at() {
    let exe = PathBuf::from(r"C:\Users\someone\AppData\Local\sidething-agent\sidething-agent.exe");
    assert_eq!(
        install_folder(&exe),
        PathBuf::from(r"C:\Users\someone\AppData\Local\sidething-agent"),
        "install would register a program from the wrong folder"
    );
}

/// What the two programs return to Windows. There is no output to check here —
/// that is what the console is for — only that a command that does not exist is
/// not treated as a run that went well, and one that does is.
///
/// The case with no arguments at all is deliberately not called: that is the run,
/// and it does not come back.
#[test]
fn a_bad_command_is_a_failed_run_and_a_good_one_is_not() {
    assert_eq!(
        dispatch(&["intall".to_string()], false),
        1,
        "Windows was told a mistyped command went well"
    );
    assert_eq!(
        dispatch(&["version".to_string()], false),
        0,
        "Windows was told `version` failed"
    );
}
