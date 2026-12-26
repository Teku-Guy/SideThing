//! Tests over the shared JSON fixtures in protocol/fixtures. Other tickets
//! (the device core, the agent, the UI) reuse the same frames, so these tests
//! are the contract: `valid/` frames must decode and encode back to the same
//! JSON, and `invalid/` frames must fail for the reason their name says.

use std::collections::BTreeSet;
use std::fmt::Debug;
use std::fs;
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::{json, Value};
use sidething_protocol::{
    proof, AttentionReason, Control, DecodeError, EngineKind, Envelope, ErrorKind, InputAction,
    MediaCommandKind, MediaSource, MessageType, Nonce, Payload, PomodoroCommandKind, PomodoroPhase,
    PowerCommandKind, Proof, Prover, Token,
};

const VALID_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/fixtures/valid");
const INVALID_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/fixtures/invalid");

/// The message types v1 uses, in the order of the table in protocol/PROTOCOL.md.
/// `notify` and `companion.mood` are v2, so they belong in `Unknown`, not here.
const V1_TYPES: [&str; 22] = [
    "hello",
    "input.event",
    "media.state",
    "media.command",
    "media.art",
    "audio.state",
    "stats.snapshot",
    "engine.status",
    "deck.layout",
    "action.run",
    "action.result",
    "pomodoro.state",
    "pomodoro.command",
    "power.command",
    "auth.challenge",
    "auth.proof",
    "pair.offer",
    "pair.answer",
    "agent.link",
    "agent.pair",
    "time.now",
    "error",
];

/// Payload fields PROTOCOL.md marks optional: every one of them needs a fixture
/// that carries it and a fixture that leaves it out. Paths are JSON pointers
/// into the payload object.
const OPTIONAL_PAYLOAD_FIELDS: [(&str, &str); 23] = [
    ("hello", "/rig"),
    ("hello", "/nonce"),
    ("hello", "/time_ms"),
    ("hello", "/utc_offset_min"),
    ("input.event", "/delta"),
    ("media.state", "/art_url"),
    ("media.command", "/value"),
    ("stats.snapshot", "/cpu/power_w"),
    ("stats.snapshot", "/cpu/temp_c"),
    ("engine.status", "/model"),
    ("engine.status", "/tokens_per_s"),
    ("engine.status", "/prompt_tokens_total"),
    ("engine.status", "/predicted_tokens_total"),
    ("deck.layout", "/pages/0/tiles/0/icon"),
    ("deck.layout", "/pages/0/tiles/0/live"),
    ("action.result", "/message"),
    ("pomodoro.state", "/block_done"),
    ("agent.link", "/offer"),
    ("agent.link", "/replaces"),
    ("agent.link", "/reason"),
    ("time.now", "/utc_offset_min"),
    ("time.now", "/rough"),
    ("error", "/re"),
];

/// Every invalid fixture and the one reason it must be rejected. `detail` is a
/// fragment the error message has to contain, so a test cannot pass by
/// rejecting the frame for some unrelated reason.
const INVALID_FRAMES: [(&str, ErrorKind, Option<&str>); 75] = [
    ("not-json-truncated", ErrorKind::InvalidJson, Some("EOF")),
    ("not-json-empty", ErrorKind::InvalidJson, Some("EOF")),
    ("not-an-object-array", ErrorKind::NotAnObject, None),
    ("not-an-object-string", ErrorKind::NotAnObject, None),
    ("not-an-object-null", ErrorKind::NotAnObject, None),
    ("missing-field-v", ErrorKind::MissingField, Some("`v`")),
    (
        "missing-field-type",
        ErrorKind::MissingField,
        Some("`type`"),
    ),
    ("missing-field-id", ErrorKind::MissingField, Some("`id`")),
    ("missing-field-ts", ErrorKind::MissingField, Some("`ts`")),
    (
        "missing-field-from",
        ErrorKind::MissingField,
        Some("`from`"),
    ),
    (
        "missing-field-payload",
        ErrorKind::MissingField,
        Some("`payload`"),
    ),
    ("field-v-is-string", ErrorKind::FieldType, Some("`v`")),
    ("field-v-is-float", ErrorKind::FieldType, Some("`v`")),
    ("field-type-is-number", ErrorKind::FieldType, Some("`type`")),
    ("field-id-is-number", ErrorKind::FieldType, Some("`id`")),
    ("field-re-is-number", ErrorKind::FieldType, Some("`re`")),
    ("field-ts-is-string", ErrorKind::FieldType, Some("`ts`")),
    ("field-ts-is-float", ErrorKind::FieldType, Some("`ts`")),
    ("field-ts-is-negative", ErrorKind::FieldType, Some("`ts`")),
    ("field-from-is-null", ErrorKind::FieldType, Some("`from`")),
    ("payload-is-array", ErrorKind::FieldType, Some("`payload`")),
    ("payload-is-null", ErrorKind::FieldType, Some("`payload`")),
    (
        "version-unsupported",
        ErrorKind::UnsupportedVersion,
        Some("1"),
    ),
    (
        "version-negative",
        ErrorKind::UnsupportedVersion,
        Some("-1"),
    ),
    (
        "version-unsupported-with-unknown-field",
        ErrorKind::UnsupportedVersion,
        Some("1"),
    ),
    (
        "version-unsupported-missing-fields",
        ErrorKind::UnsupportedVersion,
        Some("2"),
    ),
    ("from-bad-unknown-sender", ErrorKind::InvalidFrom, None),
    ("from-bad-agent-rig-uppercase", ErrorKind::InvalidFrom, None),
    ("from-bad-agent-rig-empty", ErrorKind::InvalidFrom, None),
    (
        "from-bad-agent-rig-bad-character",
        ErrorKind::InvalidFrom,
        None,
    ),
    ("from-bad-agent-no-colon", ErrorKind::InvalidFrom, None),
    ("from-bad-trailing-space", ErrorKind::InvalidFrom, None),
    (
        "envelope-unknown-field",
        ErrorKind::UnknownField,
        Some("`extra`"),
    ),
    (
        "envelope-typo-case",
        ErrorKind::UnknownField,
        Some("`Type`"),
    ),
    (
        "payload-hello-missing-role",
        ErrorKind::InvalidPayload,
        Some("`role`"),
    ),
    (
        "payload-hello-missing-version",
        ErrorKind::InvalidPayload,
        Some("`version`"),
    ),
    (
        "payload-hello-role-is-number",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-hello-nonce-is-short",
        ErrorKind::InvalidPayload,
        Some("64 lowercase hex"),
    ),
    (
        "payload-pair-offer-token-not-hex",
        ErrorKind::InvalidPayload,
        Some("64 lowercase hex"),
    ),
    (
        "payload-auth-challenge-missing-proof",
        ErrorKind::InvalidPayload,
        Some("`proof`"),
    ),
    (
        "payload-auth-proof-is-number",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-hello-utc-offset-is-float",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-pair-offer-missing-token",
        ErrorKind::InvalidPayload,
        Some("`token`"),
    ),
    (
        "payload-pair-answer-accepted-is-string",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-input-event-unknown-control",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-input-event-unknown-action",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-input-event-delta-is-string",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-media-state-missing-title",
        ErrorKind::InvalidPayload,
        Some("`title`"),
    ),
    (
        "payload-audio-state-missing-volume",
        ErrorKind::InvalidPayload,
        Some("`volume`"),
    ),
    (
        "payload-media-state-unknown-source",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-media-command-unknown-command",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-stats-snapshot-gpus-not-array",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-stats-snapshot-gpu-missing-name",
        ErrorKind::InvalidPayload,
        Some("`name`"),
    ),
    (
        "payload-stats-snapshot-missing-ram",
        ErrorKind::InvalidPayload,
        Some("`ram`"),
    ),
    (
        "payload-engine-status-unknown-engine",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-engine-status-up-is-string",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-deck-layout-tile-missing-action-id",
        ErrorKind::InvalidPayload,
        Some("`action_id`"),
    ),
    (
        "payload-deck-layout-pages-not-array",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-pomodoro-state-unknown-phase",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-pomodoro-state-block-done-is-null",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
    (
        "payload-pomodoro-state-block-done-is-false",
        ErrorKind::InvalidPayload,
        Some("left out"),
    ),
    (
        "payload-pomodoro-command-unknown-command",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-power-command-unknown-command",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-action-result-missing-ok",
        ErrorKind::InvalidPayload,
        Some("`ok`"),
    ),
    (
        "payload-error-missing-message",
        ErrorKind::InvalidPayload,
        Some("`message`"),
    ),
    (
        "payload-agent-link-missing-rig",
        ErrorKind::InvalidPayload,
        Some("`rig`"),
    ),
    (
        "payload-agent-link-unknown-state",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-agent-link-pairing-missing-offer",
        ErrorKind::InvalidPayload,
        Some("`offer`"),
    ),
    (
        "payload-agent-link-replaces-is-false",
        ErrorKind::InvalidPayload,
        Some("left out"),
    ),
    (
        "payload-time-now-missing-time-ms",
        ErrorKind::InvalidPayload,
        Some("`time_ms`"),
    ),
    (
        "payload-time-now-rough-is-false",
        ErrorKind::InvalidPayload,
        Some("left out"),
    ),
    (
        "payload-agent-link-attention-missing-reason",
        ErrorKind::InvalidPayload,
        Some("`reason`"),
    ),
    (
        "payload-agent-link-unknown-reason",
        ErrorKind::InvalidPayload,
        Some("unknown variant"),
    ),
    (
        "payload-agent-pair-missing-offer",
        ErrorKind::InvalidPayload,
        Some("`offer`"),
    ),
    (
        "payload-agent-pair-accepted-is-string",
        ErrorKind::InvalidPayload,
        Some("invalid type"),
    ),
];

fn json_files(dir: &str) -> Vec<PathBuf> {
    let entries =
        fs::read_dir(dir).unwrap_or_else(|e| panic!("fixture folder {dir} cannot be read: {e}"));
    let mut files: Vec<PathBuf> = entries
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
        .collect();
    files.sort();
    files
}

fn text_of(path: &Path) -> String {
    fs::read_to_string(path).unwrap_or_else(|e| panic!("{} unreadable: {e}", path.display()))
}

fn json_of(path: &Path) -> Value {
    let text = text_of(path);
    serde_json::from_str(&text)
        .unwrap_or_else(|e| panic!("{} must be plain JSON: {e}", path.display()))
}

fn stem(path: &Path) -> String {
    path.file_stem().unwrap().to_string_lossy().into_owned()
}

/// Decode a frame and say which file it came from when it does not work.
fn decode_valid(path: &Path) -> Envelope {
    let text = text_of(path);
    match Envelope::decode(&text) {
        Ok(envelope) => envelope,
        Err(error) => panic!(
            "{} should decode, got {error} ({:?})",
            path.display(),
            error.kind()
        ),
    }
}

#[test]
fn fixture_folders_hold_frames() {
    let valid = json_files(VALID_DIR);
    let invalid = json_files(INVALID_DIR);
    assert!(
        !valid.is_empty(),
        "{VALID_DIR} is empty: every v1 message type needs a fixture"
    );
    assert!(
        !invalid.is_empty(),
        "{INVALID_DIR} is empty: bad frames need fixtures too"
    );
}

#[test]
fn valid_fixtures_decode_and_encode_back_to_the_same_json() {
    let files = json_files(VALID_DIR);
    assert!(!files.is_empty(), "{VALID_DIR} is empty");
    for path in &files {
        let original = json_of(path);
        let encoded = decode_valid(path)
            .encode()
            .unwrap_or_else(|e| panic!("{} should encode: {e}", path.display()));
        let round_tripped: Value = serde_json::from_str(&encoded)
            .unwrap_or_else(|e| panic!("{} encoded as bad JSON: {e}", path.display()));
        assert_eq!(
            original,
            round_tripped,
            "{} did not survive decode -> encode",
            path.display()
        );
    }
}

#[test]
fn the_crate_knows_exactly_the_types_v1_uses() {
    let known: Vec<String> = MessageType::known()
        .into_iter()
        .map(|kind| kind.as_str().to_string())
        .collect();
    let expected: Vec<String> = V1_TYPES.iter().map(|name| name.to_string()).collect();
    assert_eq!(
        known, expected,
        "the crate and the table in PROTOCOL.md disagree about v1 types"
    );
}

/// One row per value of every enum in the crate, next to the exact text
/// PROTOCOL.md gives for it. Most of these spellings appear in no fixture, so
/// without this table a typo in a `rename_all` or a `rename` would pass.
#[test]
fn every_enum_value_is_written_and_read_as_the_text_in_protocol_md() {
    fn check<T: Serialize + DeserializeOwned + PartialEq + Debug>(value: T, text: &str) {
        let written = serde_json::to_string(&value)
            .unwrap_or_else(|e| panic!("{value:?} cannot be written: {e}"));
        assert_eq!(written, format!("\"{text}\""), "{value:?} is not `{text}`");
        let read: T = serde_json::from_str(&written)
            .unwrap_or_else(|e| panic!("`{text}` does not read back: {e}"));
        assert_eq!(read, value, "`{text}` does not read as {value:?}");
    }

    // control: "dial"|"b1".."b4"|"settings"|"dial_press"
    for (value, text) in [
        (Control::Dial, "dial"),
        (Control::B1, "b1"),
        (Control::B2, "b2"),
        (Control::B3, "b3"),
        (Control::B4, "b4"),
        (Control::Settings, "settings"),
        (Control::DialPress, "dial_press"),
    ] {
        check(value, text);
    }
    // action: "turn"|"press"|"hold"|"release"
    for (value, text) in [
        (InputAction::Turn, "turn"),
        (InputAction::Press, "press"),
        (InputAction::Hold, "hold"),
        (InputAction::Release, "release"),
    ] {
        check(value, text);
    }
    // source: "spotify"|"pc"|"phone"
    for (value, text) in [
        (MediaSource::Spotify, "spotify"),
        (MediaSource::Pc, "pc"),
        (MediaSource::Phone, "phone"),
    ] {
        check(value, text);
    }
    // media.command: "play_pause"|"next"|"prev"|"seek"|"skip_seconds"|"volume"
    for (value, text) in [
        (MediaCommandKind::PlayPause, "play_pause"),
        (MediaCommandKind::Next, "next"),
        (MediaCommandKind::Prev, "prev"),
        (MediaCommandKind::Seek, "seek"),
        (MediaCommandKind::SkipSeconds, "skip_seconds"),
        (MediaCommandKind::Volume, "volume"),
    ] {
        check(value, text);
    }
    // engine: "llama.cpp"|"basalt"|"strata"
    for (value, text) in [
        (EngineKind::LlamaCpp, "llama.cpp"),
        (EngineKind::Basalt, "basalt"),
        (EngineKind::Strata, "strata"),
    ] {
        check(value, text);
    }
    // phase: "work"|"break"|"idle"
    for (value, text) in [
        (PomodoroPhase::Work, "work"),
        (PomodoroPhase::Break, "break"),
        (PomodoroPhase::Idle, "idle"),
    ] {
        check(value, text);
    }
    // pomodoro.command: "start"|"pause"|"skip"|"reset"
    for (value, text) in [
        (PomodoroCommandKind::Start, "start"),
        (PomodoroCommandKind::Pause, "pause"),
        (PomodoroCommandKind::Skip, "skip"),
        (PomodoroCommandKind::Reset, "reset"),
    ] {
        check(value, text);
    }
    // power.command: "sleep"|"shutdown"|"wake"
    for (value, text) in [
        (PowerCommandKind::Sleep, "sleep"),
        (PowerCommandKind::Shutdown, "shutdown"),
        (PowerCommandKind::Wake, "wake"),
    ] {
        check(value, text);
    }
    // reason: "not_paired"|"paired_elsewhere"|"agent_unavailable"|...
    for (value, text) in [
        (AttentionReason::NotPaired, "not_paired"),
        (AttentionReason::PairedElsewhere, "paired_elsewhere"),
        (AttentionReason::AgentUnavailable, "agent_unavailable"),
        (AttentionReason::PairingFailed, "pairing_failed"),
        (AttentionReason::DeviceStorage, "device_storage"),
    ] {
        check(value, text);
    }

    // The `type` of the envelope is an enum too, and its names are in no enum.
    for name in V1_TYPES {
        let kind = MessageType::from_name(name);
        assert!(kind.is_known(), "`{name}` should be a known type");
        assert_eq!(kind.as_str(), name, "`{name}` is not round-tripped");
    }
}

#[test]
fn every_v1_type_has_at_least_one_valid_fixture() {
    let mut covered = BTreeSet::new();
    for path in json_files(VALID_DIR) {
        covered.insert(json_of(&path)["type"].as_str().unwrap().to_string());
    }
    for kind in V1_TYPES {
        assert!(
            covered.contains(kind),
            "no fixture in {VALID_DIR} covers message type `{kind}`"
        );
    }
}

#[test]
fn every_v2_or_future_type_in_the_fixtures_decodes_to_unknown() {
    let known: BTreeSet<&str> = V1_TYPES.into_iter().collect();
    let mut seen = 0;
    for path in json_files(VALID_DIR) {
        let original = json_of(&path);
        let name = original["type"].as_str().unwrap();
        if known.contains(name) {
            continue;
        }
        seen += 1;
        let envelope = decode_valid(&path);
        assert_eq!(
            envelope.kind(),
            MessageType::Unknown(name.to_string()),
            "{} should decode to an unknown type",
            path.display()
        );
        assert_eq!(envelope.unknown_type(), Some(name));
        assert_eq!(
            envelope.payload,
            Payload::Unknown {
                name: name.to_string(),
                value: original["payload"].clone(),
            },
            "{name} must keep its payload untouched"
        );
        assert!(!envelope.kind().is_known(), "{name} must not look known");
    }
    assert!(
        seen >= 3,
        "fixtures must include unknown types (notify, companion.mood, a future one), saw {seen}"
    );
}

#[test]
fn optional_payload_fields_appear_with_and_without_their_field() {
    let frames: Vec<(String, Value)> = json_files(VALID_DIR)
        .iter()
        .map(|path| {
            let frame = json_of(path);
            (frame["type"].as_str().unwrap().to_string(), frame)
        })
        .collect();

    for (kind, pointer) in OPTIONAL_PAYLOAD_FIELDS {
        let of_kind: Vec<&Value> = frames
            .iter()
            .filter(|(name, _)| name == kind)
            .map(|(_, frame)| frame)
            .collect();
        assert!(
            of_kind.len() >= 2,
            "`{kind}` needs at least two fixtures to check {pointer}"
        );
        let with = of_kind
            .iter()
            .filter(|frame| frame["payload"].pointer(pointer).is_some())
            .count();
        let without = of_kind.len() - with;
        assert!(
            with > 0 && without > 0,
            "`{kind}` fixture set must both carry and omit {pointer}: got {with} with, {without} without"
        );
    }
}

#[test]
fn the_reply_reference_is_written_only_when_it_is_there() {
    let with: Vec<PathBuf> = json_files(VALID_DIR)
        .into_iter()
        .filter(|path| json_of(path).get("re").is_some())
        .collect();
    let without = json_files(VALID_DIR).len() - with.len();
    assert!(
        !with.is_empty() && without > 0,
        "fixtures must cover a frame with `re` and one without"
    );

    let path = with.first().unwrap();
    let mut envelope = decode_valid(path);
    assert!(envelope.re.is_some(), "{} declares `re`", path.display());
    envelope.re = None;
    let encoded = envelope.encode().unwrap();
    assert!(
        !encoded.contains("\"re\""),
        "an absent `re` must be left out, not written as null: {encoded}"
    );
}

#[test]
fn invalid_fixtures_fail_for_their_own_reason() {
    let files = json_files(INVALID_DIR);
    assert!(!files.is_empty(), "{INVALID_DIR} is empty");
    let on_disk: BTreeSet<String> = files.iter().map(|path| stem(path)).collect();
    let listed: BTreeSet<String> = INVALID_FRAMES
        .iter()
        .map(|(name, ..)| (*name).to_string())
        .collect();
    assert_eq!(
        on_disk, listed,
        "{INVALID_DIR} and INVALID_FRAMES must list the same frames"
    );

    for path in &files {
        let name = stem(path);
        let (_, expected_kind, detail) = INVALID_FRAMES
            .iter()
            .find(|(listed, ..)| *listed == name)
            .unwrap_or_else(|| panic!("{name} is not in INVALID_FRAMES"));
        let error = match Envelope::decode(&text_of(path)) {
            Err(error) => error,
            Ok(envelope) => panic!("{name} should be rejected, decoded as {envelope:?}"),
        };
        assert_eq!(
            error.kind(),
            *expected_kind,
            "{name} failed as {:?} ({error}), want {expected_kind:?}",
            error.kind()
        );
        if let Some(needle) = detail {
            assert!(
                error.to_string().contains(needle),
                "{name} error {error} does not mention {needle:?}"
            );
        }
    }
}

#[test]
fn unknown_fields_inside_a_payload_are_accepted_and_dropped() {
    // A newer sender adds a field this build has never seen: the frame still
    // decodes, and the field is simply not carried on.
    let frame = r#"{"v":0,"type":"hello","id":"a9","ts":1766140000199,"from":"device",
        "payload":{"role":"core","version":"0.1.0","example_future_field":true}}"#;
    let envelope = Envelope::decode(frame)
        .unwrap_or_else(|e| panic!("a newer payload must still decode: {e}"));
    let Payload::Hello(hello) = &envelope.payload else {
        panic!("expected a typed hello payload");
    };
    assert_eq!(hello.role, "core");
    assert_eq!(hello.version, "0.1.0");
    let encoded = envelope.encode().unwrap();
    assert!(
        !encoded.contains("example_future_field"),
        "ignored fields must not be echoed: {encoded}"
    );
}

#[test]
fn junk_frames_are_rejected_without_panicking() {
    let junk = [
        "",
        " ",
        "not json at all",
        "\u{feff}{}",
        "null",
        "true",
        "0",
        "\"\"",
        "{}",
        "[]",
        "{\"v\":}",
        "{\"v\":0,\"type\":\"hello\",}",
        "{\"v\":0,\"type\":null,\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":{}}",
        "{\"v\":true,\"type\":\"hello\",\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":{}}",
        "{\"v\":0,\"type\":\"hello\",\"id\":\"a\",\"ts\":1e999,\"from\":\"device\",\"payload\":{}}",
        "{\"v\":99999999999999999999999,\"type\":\"hello\",\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":{}}",
        "{\"v\":0,\"type\":\"hello\",\"id\":\"a\",\"ts\":-1,\"from\":\"device\",\"payload\":{}}",
        "{\"v\":0,\"type\":\"hello\",\"id\":\"a\",\"ts\":1,\"from\":null,\"payload\":{}}",
        "{\"v\":0,\"type\":\"hello\",\"id\":\"a\",\"ts\":1,\"from\":\"\",\"payload\":{}}",
        "{\"v\":0,\"type\":\"hello\",\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":3}",
        "{\"v\":0,\"type\":\"hello\",\"id\":\"a\",\"ts\":1,\"from\":\"device\"}",
        "{\"v\":0,\"type\":\"hello\",\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":{},\"re\":null}",
        &format!("{{\"v\":0,\"type\":\"hello\",\"id\":\"{}\",\"ts\":1,\"from\":\"device\",\"payload\":{{}}}}", "x".repeat(100_000)),
        &format!("{}{}", "[".repeat(200), "]".repeat(200)),
        // Deep nesting must be refused, not blow the stack.
        &format!(
            "{{\"v\":0,\"type\":\"hello\",\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":{{\"a\":{}1{}}}}}",
            "{\"b\":".repeat(200),
            "}".repeat(200)
        ),
        "{\"v\":0,\"type\":\"media.state\",\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":{\"source\":\"pc\",\"app\":\"a\",\"title\":\"t\",\"artist\":\"r\",\"position_ms\":-1,\"duration_ms\":0,\"playing\":false,\"can_seek\":false}}",
        "{\"v\":0,\"type\":\"media.state\",\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":{\"source\":\"pc\",\"app\":\"a\",\"title\":\"t\",\"artist\":\"r\",\"position_ms\":18446744073709551616,\"duration_ms\":0,\"playing\":false,\"can_seek\":false}}",
        "{\"v\":0,\"type\":\"stats.snapshot\",\"id\":\"a\",\"ts\":1,\"from\":\"device\",\"payload\":{\"rig\":\"d\",\"cpu\":{\"usage_pct\":1e999},\"ram\":{\"used_mb\":0,\"total_mb\":0},\"gpus\":[]}}",
    ];
    for frame in junk {
        let start: String = frame.chars().take(120).collect();
        assert!(Envelope::decode(frame).is_err(), "accepted: {start}");
    }
}

/// Read a payload inside an otherwise good frame.
fn with_payload(kind: &str, payload: Value) -> Result<Envelope, DecodeError> {
    let frame =
        json!({"v": 0, "type": kind, "id": "a1", "ts": 1, "from": "device", "payload": payload});
    Envelope::decode(&frame.to_string())
}

#[test]
fn a_rejected_frame_keeps_its_id_when_it_has_one() {
    let bad_payload = with_payload("hello", json!({})).unwrap_err();
    assert_eq!(bad_payload.kind(), ErrorKind::InvalidPayload);
    assert_eq!(bad_payload.id.as_deref(), Some("a1"));

    let newer = Envelope::decode(r#"{"v":1,"id":"b2","auth":"x"}"#).unwrap_err();
    assert_eq!(newer.kind(), ErrorKind::UnsupportedVersion);
    assert_eq!(newer.id.as_deref(), Some("b2"));

    for frame in ["not json", "[]", "{}", r#"{"v":0,"id":7}"#] {
        assert_eq!(Envelope::decode(frame).unwrap_err().id, None, "{frame}");
    }
}

#[test]
fn an_array_is_not_an_object_and_an_object_is_not_a_name() {
    let cpu = json!({"usage_pct": 1.0});
    let ram = json!({"used_mb": 1, "total_mb": 2});
    let tile = json!({"id": "t", "label": "l", "action_id": "a"});
    let stats = |cpu: &Value, ram: &Value, gpus: Value| json!({"rig": "d", "cpu": cpu, "ram": ram, "gpus": gpus});
    let deck = |pages: Value| json!({"profile": "p", "pages": pages});

    assert!(with_payload("stats.snapshot", stats(&cpu, &ram, json!([]))).is_ok());
    assert!(with_payload("deck.layout", deck(json!([{"name": "n", "tiles": [tile]}]))).is_ok());

    let gpu = json!(["g", 1.0, 1, 2, 3.0, 4.0]);
    let live = json!({"id": "t", "label": "l", "action_id": "a", "live": ["s", "f"]});
    for (kind, payload) in [
        (
            "stats.snapshot",
            stats(&json!([1.0, 2.0, 3.0]), &ram, json!([])),
        ),
        ("stats.snapshot", stats(&cpu, &json!([1, 2]), json!([]))),
        ("stats.snapshot", stats(&cpu, &ram, json!([gpu]))),
        ("deck.layout", deck(json!([["n", []]]))),
        (
            "deck.layout",
            deck(
                json!([{"name": "n", "tiles": [["t", "l", "i", {"source": "s", "field": "f"}, "a"]]}]),
            ),
        ),
        ("deck.layout", deck(json!([{"name": "n", "tiles": [live]}]))),
        ("pomodoro.command", json!({"command": {"start": null}})),
        (
            "input.event",
            json!({"control": {"dial": null}, "action": "turn"}),
        ),
    ] {
        let error = with_payload(kind, payload.clone()).expect_err(&payload.to_string());
        assert_eq!(error.kind(), ErrorKind::InvalidPayload, "{payload}");
    }
}

#[test]
fn an_optional_field_is_left_out_and_never_null() {
    for (kind, pointer) in OPTIONAL_PAYLOAD_FIELDS {
        let mut payload = json_files(VALID_DIR)
            .iter()
            .map(|path| json_of(path))
            .find(|frame| frame["type"] == kind && frame["payload"].pointer(pointer).is_some())
            .unwrap()["payload"]
            .take();
        *payload.pointer_mut(pointer).unwrap() = Value::Null;
        let error = with_payload(kind, payload).expect_err(&format!("{kind} {pointer}"));
        assert_eq!(error.kind(), ErrorKind::InvalidPayload, "{kind} {pointer}");
    }
}

const TOKEN: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

#[test]
fn a_token_is_never_shown_and_only_equals_the_same_secret() {
    let token = Token::new(TOKEN).unwrap();
    assert_eq!(format!("{token:?}"), "Token(..)");

    let offer = with_payload("pair.offer", json!({"rig": "desktop", "token": TOKEN})).unwrap();
    let shown = format!("{offer:?}");
    assert!(!shown.contains(TOKEN), "the token is in {shown}");
    // It still goes out on the wire, where the other side needs it.
    assert!(offer.encode().unwrap().contains(TOKEN));

    assert_eq!(token, Token::new(TOKEN).unwrap());
    let last_differs = format!("{}e", &TOKEN[..63]);
    let first_differs = format!("1{}", &TOKEN[1..]);
    for other in [last_differs, first_differs] {
        assert_ne!(token, Token::new(other.clone()).unwrap(), "{other:?}");
    }
}

#[test]
fn tokens_nonces_and_proofs_are_64_lowercase_hex_characters_or_nothing() {
    let long = format!("{TOKEN}0");
    let upper = TOKEN.to_uppercase();
    let not_hex = format!("{}g", &TOKEN[..63]);
    for bad in ["", "0123456789abcdef", &TOKEN[1..], &long, &upper, &not_hex] {
        assert!(Token::new(bad).is_none(), "{bad:?}");
        assert!(Nonce::new(bad).is_none(), "{bad:?}");
        assert!(Proof::new(bad).is_none(), "{bad:?}");

        let offer = with_payload("pair.offer", json!({"rig": "desktop", "token": bad}));
        let error = offer.expect_err(bad);
        assert_eq!(error.kind(), ErrorKind::InvalidPayload);
        // The refusal does not repeat what may be most of a real token.
        assert!(
            bad.is_empty() || !error.to_string().contains(bad),
            "{error}"
        );
    }
    assert_eq!(Token::from_bytes(&[0xab; 32]).expose(), "ab".repeat(32));
    assert_eq!(Nonce::new(TOKEN).unwrap().as_str(), TOKEN);
}

/// The same numbers as the worked example in PROTOCOL.md, checked there with
/// another HMAC-SHA256 than this crate's.
#[test]
fn a_proof_is_the_hmac_in_protocol_md_and_differs_for_each_side_and_link() {
    let token = Token::new(TOKEN).unwrap();
    let core_nonce = Nonce::new("c0".repeat(32)).unwrap();
    let agent_nonce = Nonce::new("a9".repeat(32)).unwrap();
    let agent = proof(&token, Prover::Agent, &core_nonce, &agent_nonce);
    let core = proof(&token, Prover::Core, &core_nonce, &agent_nonce);
    let expect = |text: &str| Proof::new(text).unwrap();
    assert_eq!(
        agent,
        expect("270163f28be4d1ef0553e3cf12ded0b486748461da9751a845be19b0ea53592b")
    );
    assert_eq!(
        core,
        expect("e3ed5e01e64d4f49a5de5a877c9333edf990202b62a8ecf30238cecad6ac9e96")
    );
    assert_ne!(agent, core, "one side's proof is not the other's");
    assert_eq!(format!("{agent:?}"), "Proof(..)");

    // Another link, another token, or the nonces swapped: another proof.
    let other_token = Token::new("f".repeat(64)).unwrap();
    for other in [
        proof(&token, Prover::Core, &agent_nonce, &core_nonce),
        proof(&token, Prover::Core, &core_nonce, &core_nonce),
        proof(&other_token, Prover::Core, &core_nonce, &agent_nonce),
    ] {
        assert_ne!(other, core);
    }

    // The fixtures carry the same example.
    let challenge = decode_valid(&Path::new(VALID_DIR).join("auth-challenge.json"));
    let Payload::AuthChallenge(challenge) = challenge.payload else {
        panic!("auth-challenge.json is not an auth.challenge");
    };
    assert_eq!(challenge.nonce, agent_nonce);
    assert_eq!(challenge.proof, agent);
}
