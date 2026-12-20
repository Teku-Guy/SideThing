//! Why a frame was refused. Each variant carries what a caller needs to log
//! the problem or answer with an `error` frame.

use std::fmt;

use crate::PROTOCOL_VERSION;

/// What kind of thing is wrong with a frame. Callers match on this to choose
/// between logging and ignoring, answering with `error`, or closing the link.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorKind {
    /// The text is not JSON.
    InvalidJson,
    /// JSON, but not a single object.
    NotAnObject,
    /// A required envelope field is absent.
    MissingField,
    /// An envelope field holds the wrong kind of JSON value.
    FieldType,
    /// `v` is set to something other than what this build speaks.
    UnsupportedVersion,
    /// A top-level envelope field, which `additionalProperties: false` forbids.
    UnknownField,
    /// `from` is not `device`, `ui` or `agent:<rig>`.
    InvalidFrom,
    /// A known `type` whose payload does not match PROTOCOL.md.
    InvalidPayload,
    /// `encode` was given a message no receiver would take.
    Encode,
}

/// One rejection, with enough detail to act on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProtocolError {
    /// `reason` is the JSON parser's own words.
    InvalidJson(String),
    /// The frame was a number, string, array or `null`.
    NotAnObject,
    /// `field` is the envelope field that is absent.
    MissingField(&'static str),
    /// `field` was present but not `expected`.
    FieldType {
        field: &'static str,
        expected: &'static str,
    },
    /// `found` is the version number in the frame.
    UnsupportedVersion(i64),
    /// `field` is the extra top-level key.
    UnknownField(String),
    /// `found` is the offending `from` value.
    InvalidFrom(String),
    /// `kind` is the message type; `reason` is what the payload got wrong.
    InvalidPayload { kind: String, reason: String },
    /// `reason` is why writing the frame failed.
    Encode(String),
}

impl ProtocolError {
    /// The category of this error, for callers that only branch on the kind.
    pub fn kind(&self) -> ErrorKind {
        match self {
            Self::InvalidJson(_) => ErrorKind::InvalidJson,
            Self::NotAnObject => ErrorKind::NotAnObject,
            Self::MissingField(_) => ErrorKind::MissingField,
            Self::FieldType { .. } => ErrorKind::FieldType,
            Self::UnsupportedVersion(_) => ErrorKind::UnsupportedVersion,
            Self::UnknownField(_) => ErrorKind::UnknownField,
            Self::InvalidFrom(_) => ErrorKind::InvalidFrom,
            Self::InvalidPayload { .. } => ErrorKind::InvalidPayload,
            Self::Encode(_) => ErrorKind::Encode,
        }
    }
}

impl fmt::Display for ProtocolError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidJson(reason) => write!(f, "frame is not valid JSON: {reason}"),
            Self::NotAnObject => write!(f, "frame is not a JSON object"),
            Self::MissingField(field) => write!(f, "frame is missing envelope field `{field}`"),
            Self::FieldType { field, expected } => {
                write!(f, "envelope field `{field}` must be {expected}")
            }
            Self::UnsupportedVersion(found) => write!(
                f,
                "unsupported protocol version {found}, this build speaks {PROTOCOL_VERSION}"
            ),
            Self::UnknownField(field) => write!(f, "unknown envelope field `{field}`"),
            Self::InvalidFrom(found) => write!(
                f,
                "`from` must be `device`, `ui` or `agent:<rig>`, found `{found}`"
            ),
            Self::InvalidPayload { kind, reason } => {
                write!(f, "payload for `{kind}` is invalid: {reason}")
            }
            Self::Encode(reason) => write!(f, "could not write frame: {reason}"),
        }
    }
}

impl std::error::Error for ProtocolError {}

/// A frame `decode` refused. `id` is the frame's own id when it had a readable
/// one, so the receiver can set `re` on the `error` it sends back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecodeError {
    pub id: Option<String>,
    pub error: ProtocolError,
}

impl DecodeError {
    /// The category of the error inside.
    pub fn kind(&self) -> ErrorKind {
        self.error.kind()
    }
}

impl fmt::Display for DecodeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.error.fmt(f)
    }
}

impl std::error::Error for DecodeError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        Some(&self.error)
    }
}
