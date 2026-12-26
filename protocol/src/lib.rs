//! Side Thing protocol v0: the envelope and every payload shape the first
//! version of the protocol uses.
//!
//! [`protocol/PROTOCOL.md`](https://github.com/Teku-Guy/SideThing/blob/main/protocol/PROTOCOL.md)
//! is the source of truth for field names, optional fields and enum values, and
//! `protocol/messages.schema.json` is the machine-readable form of the
//! envelope. This crate is the one implementation of both for Rust, so a frame
//! cannot be valid in the core and rejected on the PC.
//!
//! Two entry points: [`Envelope::decode`] for a frame that arrived, and
//! [`Envelope::encode`] for one going out.
//!
//! ```
//! use sidething_protocol::{Envelope, MessageType};
//!
//! let frame = r#"{"v":0,"type":"action.run","id":"b1","ts":1766140000123,
//!                 "from":"ui","payload":{"action_id":"wake-desktop"}}"#;
//! let envelope = Envelope::decode(frame).expect("a well formed frame");
//! assert_eq!(envelope.kind(), MessageType::ActionRun);
//! assert_eq!(envelope.re, None);
//! let written = envelope.encode().expect("it goes back out");
//! assert!(written.contains("\"action_id\":\"wake-desktop\""));
//! assert!(!written.contains("\"re\""));
//! ```

mod envelope;
mod error;
mod messages;

pub use envelope::{Envelope, Source, ENVELOPE_FIELDS};
pub use error::{DecodeError, ErrorKind, ProtocolError};
pub use messages::{
    proof, ActionResultPayload, ActionRunPayload, AgentLinkPayload, AgentLinkState,
    AgentPairPayload, AttentionReason, AudioStatePayload, AuthChallengePayload, AuthProofPayload,
    Control, CpuStats, DeckLayoutPayload, DeckPage, DeckTile, EngineKind, EngineStatusPayload,
    ErrorPayload, GpuStats, HelloPayload, InputAction, InputEventPayload, LiveField,
    MediaArtPayload, MediaCommandKind, MediaCommandPayload, MediaSource, MediaStatePayload,
    MessageType, Nonce, PairAnswerPayload, PairOfferPayload, Payload, PomodoroCommandKind,
    PomodoroCommandPayload, PomodoroPhase, PomodoroStatePayload, PowerCommandKind,
    PowerCommandPayload, Proof, Prover, RamStats, StatsSnapshotPayload, TimeNowPayload, Token,
};

/// The protocol version this crate speaks, sent as the envelope's `v`. It goes
/// up only with a change the reviewer has signed off in `PROTOCOL.md`.
pub const PROTOCOL_VERSION: u8 = 0;
