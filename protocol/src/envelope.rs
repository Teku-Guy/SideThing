//! The v0 envelope: the seven fields every frame carries, and the only two
//! ways in and out of this crate.

use std::borrow::Cow;
use std::fmt;

use serde::Serialize;
use serde::Serializer;
use serde_json::Value;

use crate::error::{DecodeError, ProtocolError};
use crate::messages::{MessageType, Payload};
use crate::PROTOCOL_VERSION;

/// The whole set of top-level fields an envelope may carry. Anything else is
/// refused, per `additionalProperties: false` in messages.schema.json.
pub const ENVELOPE_FIELDS: [&str; 7] = ["v", "type", "id", "re", "ts", "from", "payload"];

/// One message on any Side Thing link. Its type and protocol version are not
/// fields: the payload decides the type, so the two cannot disagree.
#[derive(Debug, Clone, PartialEq)]
pub struct Envelope {
    /// Unique per message.
    pub id: String,
    /// On a reply, the `id` of the frame it answers.
    pub re: Option<String>,
    /// Unix milliseconds.
    pub ts: u64,
    /// Who sent it.
    pub from: Source,
    pub payload: Payload,
}

/// The frame as it goes on the wire.
#[derive(Serialize)]
struct Wire<'a> {
    v: u8,
    #[serde(rename = "type")]
    kind: &'a str,
    id: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    re: Option<&'a str>,
    ts: u64,
    from: &'a Source,
    payload: &'a Payload,
}

impl Envelope {
    /// A message that answers nothing. Set `re` on it to make it a reply.
    pub fn new(id: impl Into<String>, ts: u64, from: Source, payload: Payload) -> Self {
        Self {
            id: id.into(),
            re: None,
            ts,
            from,
            payload,
        }
    }

    /// Read one frame of text. Never panics: every problem comes back as a
    /// [`DecodeError`], with the frame's `id` when it could be read.
    pub fn decode(frame: &str) -> Result<Self, DecodeError> {
        let value: Value = serde_json::from_str(frame).map_err(|error| DecodeError {
            id: None,
            error: ProtocolError::InvalidJson(error.to_string()),
        })?;
        Self::from_value(&value).map_err(|error| DecodeError {
            id: value.get("id").and_then(Value::as_str).map(str::to_string),
            error,
        })
    }

    fn from_value(value: &Value) -> Result<Self, ProtocolError> {
        let Some(fields) = value.as_object() else {
            return Err(ProtocolError::NotAnObject);
        };
        let required = |name: &'static str| -> Result<&Value, ProtocolError> {
            fields.get(name).ok_or(ProtocolError::MissingField(name))
        };
        let wrong_type = |field, expected| ProtocolError::FieldType { field, expected };
        let text = |name: &'static str| -> Result<&str, ProtocolError> {
            required(name)?
                .as_str()
                .ok_or_else(|| wrong_type(name, "a string"))
        };

        // First, because a newer version may have other fields.
        let version = required("v")?
            .as_i64()
            .ok_or_else(|| wrong_type("v", "an integer"))?;
        if version != i64::from(PROTOCOL_VERSION) {
            return Err(ProtocolError::UnsupportedVersion(version));
        }
        // Before the missing fields, so `Type` is reported as the typo it is.
        for key in fields.keys() {
            if !ENVELOPE_FIELDS.contains(&key.as_str()) {
                return Err(ProtocolError::UnknownField(key.clone()));
            }
        }

        let kind = MessageType::from_name(text("type")?);
        let id = text("id")?.to_string();
        let ts = required("ts")?
            .as_u64()
            .ok_or_else(|| wrong_type("ts", "a whole number, zero or more"))?;
        let from = Source::parse(text("from")?)?;
        let payload = required("payload")?;
        if !payload.is_object() {
            return Err(wrong_type("payload", "an object"));
        }
        let re = match fields.contains_key("re") {
            true => Some(text("re")?.to_string()),
            false => None,
        };
        Ok(Self {
            id,
            re,
            ts,
            from,
            payload: Payload::from_json(kind, payload.clone())?,
        })
    }

    /// Write this message as one line of JSON. Refuses anything `decode` would
    /// not take back: a bad agent name, a number that is not finite, or a
    /// [`Payload::Unknown`] that names a known type or is not an object.
    pub fn encode(&self) -> Result<String, ProtocolError> {
        if let Source::Agent(rig) = &self.from {
            if !is_rig(rig) {
                return Err(ProtocolError::InvalidFrom(self.from.as_str().into_owned()));
            }
        }
        self.payload.check_writable()?;
        let wire = Wire {
            v: PROTOCOL_VERSION,
            kind: self.payload.type_name(),
            id: &self.id,
            re: self.re.as_deref(),
            ts: self.ts,
            from: &self.from,
            payload: &self.payload,
        };
        serde_json::to_string(&wire).map_err(|error| ProtocolError::Encode(error.to_string()))
    }

    /// The message type, taken from the payload.
    pub fn kind(&self) -> MessageType {
        self.payload.message_type()
    }

    /// The `type` name when this build does not know it, for the log.
    pub fn unknown_type(&self) -> Option<&str> {
        match &self.payload {
            Payload::Unknown { name, .. } => Some(name),
            _ => None,
        }
    }
}

/// The `from` field: `device`, `ui` or `agent:<rig>`, matching the pattern
/// `^(device|ui|agent:[a-z0-9-]+)$` in messages.schema.json.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Source {
    /// The core on the Car Thing.
    Device,
    /// The kiosk UI on the Car Thing.
    Ui,
    /// An agent, holding only its rig name: the `agent:` prefix is implied.
    Agent(String),
}

impl Source {
    /// Read a `from` value, refusing anything the schema pattern would not match.
    pub fn parse(value: &str) -> Result<Self, ProtocolError> {
        if value == "device" {
            return Ok(Self::Device);
        }
        if value == "ui" {
            return Ok(Self::Ui);
        }
        match value.strip_prefix("agent:") {
            Some(rig) if is_rig(rig) => Ok(Self::Agent(rig.to_string())),
            _ => Err(ProtocolError::InvalidFrom(value.to_string())),
        }
    }

    /// The rig name of an `agent:<rig>` sender, `None` for `device` and `ui`.
    pub fn rig(&self) -> Option<&str> {
        match self {
            Self::Agent(rig) => Some(rig),
            Self::Device | Self::Ui => None,
        }
    }

    /// The value as it goes on the wire.
    pub fn as_str(&self) -> Cow<'_, str> {
        match self {
            Self::Device => Cow::Borrowed("device"),
            Self::Ui => Cow::Borrowed("ui"),
            Self::Agent(rig) => Cow::Owned(format!("agent:{rig}")),
        }
    }
}

/// `rig` in `agent:<rig>`: one or more of `a` to `z`, `0` to `9`, and `-`.
fn is_rig(rig: &str) -> bool {
    !rig.is_empty()
        && rig
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

impl Serialize for Source {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.as_str())
    }
}

impl fmt::Display for Source {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorKind;

    #[test]
    fn accepts_the_three_senders_the_schema_allows() {
        for (value, expected) in [
            ("device", Source::Device),
            ("ui", Source::Ui),
            ("agent:desktop", Source::Agent("desktop".to_string())),
            ("agent:a", Source::Agent("a".to_string())),
            ("agent:rig-2", Source::Agent("rig-2".to_string())),
            ("agent:x-1-2-3", Source::Agent("x-1-2-3".to_string())),
        ] {
            let parsed = Source::parse(value)
                .unwrap_or_else(|error| panic!("`{value}` should be a valid sender: {error}"));
            assert_eq!(parsed, expected);
            assert_eq!(&parsed.as_str(), value);
            assert_eq!(&parsed.to_string(), value);
        }
    }

    #[test]
    fn refuses_every_from_the_schema_pattern_does_not_match() {
        for value in [
            "",
            " ",
            "device ",
            " device",
            "Device",
            "DEVICE",
            "ui ",
            "devices",
            "core",
            "agent",
            "agent:",
            "agent:Desktop",
            "agent:my_rig",
            "agent:my rig",
            "agent:rig/one",
            "agent:a.b",
            "agent:rigé",
            "agents:desktop",
            "xagent:desktop",
        ] {
            let error = Source::parse(value)
                .err()
                .unwrap_or_else(|| panic!("`{value}` should not be a valid sender"));
            assert_eq!(error.kind(), ErrorKind::InvalidFrom, "for `{value}`");
        }
    }

    #[test]
    fn only_an_agent_carries_a_rig_name() {
        assert_eq!(Source::Device.rig(), None);
        assert_eq!(Source::Ui.rig(), None);
        assert_eq!(Source::Agent("laptop".to_string()).rig(), Some("laptop"));
    }
}
