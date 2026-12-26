//! Everything `encode` writes must be a frame `decode` takes back.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use sidething_protocol::{
    ActionResultPayload, ActionRunPayload, AgentLinkPayload, AgentLinkState, AgentPairPayload,
    AuthChallengePayload, AuthProofPayload, CpuStats, DeckLayoutPayload, DeckPage, DeckTile,
    EngineKind, EngineStatusPayload, Envelope, ErrorKind, GpuStats, HelloPayload, InputAction,
    InputEventPayload, MediaCommandKind, MediaCommandPayload, MediaSource, MediaStatePayload,
    MessageType, Nonce, PairAnswerPayload, PairOfferPayload, Payload, PomodoroCommandKind,
    PomodoroCommandPayload, PomodoroPhase, PomodoroStatePayload, PowerCommandKind,
    PowerCommandPayload, Proof, RamStats, Source, StatsSnapshotPayload, Token,
};

const VALID_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/fixtures/valid");

fn frame(payload: Payload) -> Envelope {
    Envelope::new("t1", 1_766_140_000_199, Source::Device, payload)
}

fn unknown(name: &str, value: Value) -> Payload {
    Payload::Unknown {
        name: name.to_string(),
        value,
    }
}

/// One valid payload for each type.
fn sample(kind: &MessageType) -> Payload {
    match kind {
        MessageType::Hello => Payload::Hello(HelloPayload {
            role: "core".to_string(),
            rig: None,
            version: "0.1.0".to_string(),
            nonce: Some(Nonce::new("c0".repeat(32)).unwrap()),
            time_ms: None,
            utc_offset_min: Some(-480),
        }),
        MessageType::InputEvent => Payload::InputEvent(InputEventPayload {
            control: sidething_protocol::Control::Dial,
            action: InputAction::Turn,
            delta: Some(-3),
        }),
        MessageType::MediaState => Payload::MediaState(MediaStatePayload {
            source: MediaSource::Pc,
            app: "example-app".to_string(),
            title: "example-title".to_string(),
            artist: "example-artist".to_string(),
            position_ms: 1_200,
            duration_ms: 240_000,
            playing: true,
            can_seek: true,
            art_url: None,
        }),
        MessageType::MediaCommand => Payload::MediaCommand(MediaCommandPayload {
            source: MediaSource::Pc,
            command: MediaCommandKind::Volume,
            value: Some(0.4),
        }),
        MessageType::MediaArt => Payload::MediaArt(sidething_protocol::MediaArtPayload {
            key: "0123456789abcdef".to_string(),
            mime: "image/jpeg".to_string(),
            part: 0,
            parts: 2,
            data: "/9j/4AAQ".to_string(),
        }),
        MessageType::AudioState => {
            Payload::AudioState(sidething_protocol::AudioStatePayload { volume: 0.4 })
        }
        MessageType::StatsSnapshot => Payload::StatsSnapshot(stats()),
        MessageType::EngineStatus => Payload::EngineStatus(EngineStatusPayload {
            rig: "desktop".to_string(),
            engine: EngineKind::Basalt,
            up: true,
            model: None,
            tokens_per_s: Some(24.7),
            prompt_tokens_total: None,
            predicted_tokens_total: None,
        }),
        MessageType::DeckLayout => Payload::DeckLayout(DeckLayoutPayload {
            profile: "work".to_string(),
            pages: vec![DeckPage {
                name: "main".to_string(),
                tiles: vec![DeckTile {
                    id: "t1".to_string(),
                    label: "Wake".to_string(),
                    icon: None,
                    live: None,
                    action_id: "wake-desktop".to_string(),
                }],
            }],
        }),
        MessageType::ActionRun => Payload::ActionRun(ActionRunPayload {
            action_id: "wake-desktop".to_string(),
        }),
        MessageType::ActionResult => Payload::ActionResult(ActionResultPayload {
            action_id: "wake-desktop".to_string(),
            ok: true,
            message: None,
        }),
        MessageType::PomodoroState => Payload::PomodoroState(PomodoroStatePayload {
            phase: PomodoroPhase::Work,
            block_index: 1,
            blocks_total: 4,
            remaining_s: 1_500,
            block_done: false,
        }),
        MessageType::PomodoroCommand => Payload::PomodoroCommand(PomodoroCommandPayload {
            command: PomodoroCommandKind::Start,
        }),
        MessageType::PowerCommand => Payload::PowerCommand(PowerCommandPayload {
            target_rig: "desktop".to_string(),
            command: PowerCommandKind::Wake,
        }),
        MessageType::AuthChallenge => Payload::AuthChallenge(AuthChallengePayload {
            nonce: Nonce::new("a9".repeat(32)).unwrap(),
            proof: Proof::new("5e".repeat(32)).unwrap(),
        }),
        MessageType::AuthProof => Payload::AuthProof(AuthProofPayload {
            proof: Proof::new("5e".repeat(32)).unwrap(),
        }),
        MessageType::PairOffer => Payload::PairOffer(PairOfferPayload {
            rig: "desktop".to_string(),
            token: Token::new("0123456789abcdef".repeat(4)).unwrap(),
        }),
        MessageType::PairAnswer => Payload::PairAnswer(PairAnswerPayload { accepted: true }),
        MessageType::AgentLink => Payload::AgentLink(AgentLinkPayload {
            rig: "desktop".to_string(),
            state: AgentLinkState::Pairing {
                offer: "o1".to_string(),
                replaces: true,
            },
        }),
        MessageType::AgentPair => Payload::AgentPair(AgentPairPayload {
            rig: "desktop".to_string(),
            offer: "o1".to_string(),
            accepted: true,
        }),
        MessageType::TimeNow => Payload::TimeNow(sidething_protocol::TimeNowPayload {
            time_ms: 1_766_140_060_128,
            utc_offset_min: Some(-480),
            rough: true,
        }),
        MessageType::Error => Payload::Error(sidething_protocol::ErrorPayload {
            code: "bad_frame".to_string(),
            message: "Example frame rejected".to_string(),
            re: None,
        }),
        MessageType::Unknown(name) => unknown(name, json!({"example": name})),
    }
}

/// A stats frame with one of each kind of number field, so a rule about
/// non-finite numbers can be checked on a required field (`usage_pct`) and an
/// optional one (`power_w`) at once.
fn stats() -> StatsSnapshotPayload {
    StatsSnapshotPayload {
        rig: "desktop".to_string(),
        cpu: CpuStats {
            usage_pct: 12.5,
            power_w: Some(45.0),
            temp_c: None,
        },
        ram: RamStats {
            used_mb: 12_000,
            total_mb: 32_768,
        },
        gpus: vec![GpuStats {
            name: "example-gpu".to_string(),
            usage_pct: 30.0,
            vram_used_mb: 4_000,
            vram_total_mb: 16_000,
            power_w: 120.0,
            temp_c: 61.0,
        }],
    }
}

fn json_files(dir: &str) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("fixture folder {dir} cannot be read: {e}"))
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
        .collect();
    files.sort();
    files
}

/// Encode, say which file or frame it came from when it does not work, and
/// return the text.
fn written(envelope: &Envelope, what: &Path) -> String {
    envelope
        .encode()
        .unwrap_or_else(|e| panic!("{} should encode, got {e} ({:?})", what.display(), e.kind()))
}

#[test]
fn encode_refuses_an_unknown_type_that_names_a_type_this_build_knows() {
    // decode puts an unrecognised name in `Unknown`, so this shape is reachable
    // without anyone typing it by hand. Writing it back out would send a known
    // type with an unvalidated payload.
    for kind in MessageType::known() {
        let envelope = frame(unknown(kind.as_str(), json!({"anything": true})));
        let error = envelope.encode().expect_err(&format!(
            "`{}` is known, so it must not be sent as Unknown",
            kind.as_str()
        ));
        assert_eq!(error.kind(), ErrorKind::Encode);
        assert!(
            error.to_string().contains(kind.as_str()),
            "the error should name the type: {error}"
        );
    }
}

#[test]
fn encode_refuses_an_unknown_payload_that_is_not_an_object() {
    for value in [
        Value::Null,
        json!(3),
        json!("three"),
        json!(true),
        json!([{"role": "core"}]),
    ] {
        let envelope = frame(unknown("notify", value.clone()));
        let error = envelope
            .encode()
            .expect_err(&format!("a payload of {value} is not a frame"));
        assert_eq!(error.kind(), ErrorKind::Encode, "for {value}");
    }
}

#[test]
fn a_future_type_still_encodes() {
    // The whole point of `Unknown` is that a newer sender is relayed and logged,
    // so a real future type must not be caught by these rules.
    for name in ["notify", "companion.mood", "a.type.nobody.has.shipped"] {
        let envelope = frame(unknown(name, json!({"app": "example", "body": "hello"})));
        let text = written(&envelope, Path::new(name));
        let back =
            Envelope::decode(&text).unwrap_or_else(|e| panic!("`{name}` came back bad: {e}"));
        assert_eq!(back, envelope);
        assert_eq!(back.unknown_type(), Some(name));
    }
}

#[test]
fn everything_encode_writes_is_accepted_by_decode() {
    let mut checked = 0;
    for kind in MessageType::known() {
        let envelope = frame(sample(&kind));
        assert_eq!(envelope.kind(), kind);
        let text = written(&envelope, Path::new(kind.as_str()));
        let back = Envelope::decode(&text).unwrap_or_else(|e| {
            panic!(
                "`{}` was written but will not read back: {e}",
                kind.as_str()
            )
        });
        assert_eq!(
            back,
            envelope,
            "`{}` changed on the round trip",
            kind.as_str()
        );
        checked += 1;
    }

    let future = frame(unknown("notify", json!({"app": "example"})));
    let text = written(&future, Path::new("notify"));
    assert_eq!(Envelope::decode(&text).unwrap(), future);
    checked += 1;

    // And the shared fixtures, which are the frames the real links carry.
    for file in json_files(VALID_DIR) {
        let text = fs::read_to_string(&file)
            .unwrap_or_else(|e| panic!("{} unreadable: {e}", file.display()));
        let envelope = Envelope::decode(&text)
            .unwrap_or_else(|e| panic!("{} should decode: {e}", file.display()));
        let encoded = written(&envelope, &file);
        let back = Envelope::decode(&encoded).unwrap_or_else(|e| {
            panic!("{} was written but will not read back: {e}", file.display())
        });
        assert_eq!(
            back,
            envelope,
            "{} changed on the round trip",
            file.display()
        );
        checked += 1;
    }

    assert!(
        checked > 30,
        "expected every type and fixture, checked {checked}"
    );
}

#[test]
fn encode_refuses_a_non_finite_number_in_a_required_field() {
    // serde_json writes NaN and infinity as `null`, and PROTOCOL.md has no null
    // in these fields, so the frame would go out looking fine here and come
    // back rejected by the receiver.
    for bad in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        let gpus = move |gpu: GpuStats| StatsSnapshotPayload {
            gpus: vec![gpu],
            ..stats()
        };
        let cases: Vec<(&str, Payload)> = vec![
            (
                "cpu.usage_pct",
                Payload::StatsSnapshot(StatsSnapshotPayload {
                    cpu: CpuStats {
                        usage_pct: bad,
                        ..stats().cpu
                    },
                    ..stats()
                }),
            ),
            (
                "gpus[0].usage_pct",
                Payload::StatsSnapshot(gpus(GpuStats {
                    usage_pct: bad,
                    ..stats().gpus[0].clone()
                })),
            ),
            (
                "gpus[0].power_w",
                Payload::StatsSnapshot(gpus(GpuStats {
                    power_w: bad,
                    ..stats().gpus[0].clone()
                })),
            ),
            (
                "gpus[0].temp_c",
                Payload::StatsSnapshot(gpus(GpuStats {
                    temp_c: bad,
                    ..stats().gpus[0].clone()
                })),
            ),
        ];
        for (field, payload) in cases {
            let envelope = frame(payload);
            let error = envelope
                .encode()
                .expect_err(&format!("{bad} in `{field}` must not be written"));
            assert_eq!(error.kind(), ErrorKind::Encode, "for `{field}`");
            assert!(
                error.to_string().contains(field),
                "`{field}` is not a number JSON can hold, and the error says so: {error}"
            );
        }
    }
}

#[test]
fn encode_refuses_a_non_finite_number_in_an_optional_field() {
    for bad in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        let cases: Vec<(&str, Payload)> = vec![
            (
                "cpu.power_w",
                Payload::StatsSnapshot(StatsSnapshotPayload {
                    cpu: CpuStats {
                        power_w: Some(bad),
                        ..stats().cpu
                    },
                    ..stats()
                }),
            ),
            (
                "cpu.temp_c",
                Payload::StatsSnapshot(StatsSnapshotPayload {
                    cpu: CpuStats {
                        temp_c: Some(bad),
                        ..stats().cpu
                    },
                    ..stats()
                }),
            ),
            (
                "media.command value",
                Payload::MediaCommand(MediaCommandPayload {
                    value: Some(bad),
                    ..match sample(&MessageType::MediaCommand) {
                        Payload::MediaCommand(payload) => payload,
                        _ => unreachable!(),
                    }
                }),
            ),
            (
                "engine.status tokens_per_s",
                Payload::EngineStatus(EngineStatusPayload {
                    tokens_per_s: Some(bad),
                    ..match sample(&MessageType::EngineStatus) {
                        Payload::EngineStatus(payload) => payload,
                        _ => unreachable!(),
                    }
                }),
            ),
        ];
        for (field, payload) in cases {
            let envelope = frame(payload);
            let error = envelope.encode().expect_err(&format!(
                "{bad} in the optional `{field}` must not be written"
            ));
            assert_eq!(error.kind(), ErrorKind::Encode, "for `{field}`");
            assert!(
                error.to_string().contains(field),
                "`{field}` is not a number JSON can hold, and the error says so: {error}"
            );
        }
    }
}

#[test]
fn every_finite_number_still_encodes() {
    // The rule is about what JSON cannot hold, not about what looks ordinary:
    // the largest and smallest doubles, zero and a tiny denormal all go out.
    for value in [
        f64::MAX,
        f64::MIN,
        f64::MIN_POSITIVE,
        0.0,
        -0.0,
        1e-320,
        0.1,
    ] {
        let envelope = frame(Payload::StatsSnapshot(StatsSnapshotPayload {
            cpu: CpuStats {
                usage_pct: value,
                power_w: Some(value),
                ..stats().cpu
            },
            ..stats()
        }));
        let text = written(&envelope, Path::new("stats.snapshot"));
        let back =
            Envelope::decode(&text).unwrap_or_else(|e| panic!("{value} was written badly: {e}"));
        assert_eq!(back, envelope);
    }
}

#[test]
fn encode_refuses_an_agent_name_that_decode_would_refuse() {
    // `Source::Agent` is public and holds a plain `String`, so a caller can put
    // any name in it and `as_str` writes it verbatim:
    // `Source::Agent("My PC".to_string())` goes out as `"from":"agent:My PC"`,
    // which `decode` refuses. Such a frame would be readable by nobody but the
    // sender, so `encode` has to stop it leaving.
    for rig in ["My PC", "my rig", "Desktop", ""] {
        let envelope = Envelope {
            from: Source::Agent(rig.to_string()),
            ..frame(sample(&MessageType::Hello))
        };
        let wire = format!("agent:{rig}");
        let error = envelope
            .encode()
            .expect_err(&format!("`{wire}` is not a sender decode takes"));
        assert_eq!(error.kind(), ErrorKind::InvalidFrom, "for `{wire}`");
        assert!(
            error.to_string().contains(&wire),
            "the error should name the `from` value it refused: {error}"
        );
    }
}

#[test]
fn a_rig_name_decode_accepts_still_encodes() {
    // The rule is only about names the schema pattern would not match.
    for rig in ["desktop", "laptop-rig", "a", "rig-2", "x1-2"] {
        let envelope = Envelope {
            from: Source::Agent(rig.to_string()),
            ..frame(sample(&MessageType::Hello))
        };
        let text = written(&envelope, Path::new("agent"));
        let back = Envelope::decode(&text)
            .unwrap_or_else(|e| panic!("`agent:{rig}` was written badly: {e}"));
        assert_eq!(back, envelope, "`agent:{rig}` changed on the round trip");
    }
}
