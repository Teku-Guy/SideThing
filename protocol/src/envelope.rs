//! The v0 envelope: the seven fields every frame carries, and the only two
//! ways in and out of this crate.

use std::borrow::Cow;
use std::fmt;

use serde::Serialize;
use serde::Serializer;
use serde_json::Value;

use crate::error::ProtocolError;
use crate::messages::{MessageType, Payload};
use crate::PROTOCOL_VERSION;

/// The whole set of top-level fields an envelope may carry. Anything else is
/// refused, per `additionalProperties: false` in messages.schema.json.
pub const ENVELOPE_FIELDS: [&str; 7] = ["v", "type", "id", "re", "ts", "from", "payload"];

/// One message on any Side Thing link.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Envelope {
    /// Protocol version, always [`PROTOCOL_VERSION`].
    pub v: u8,
    /// The `type` field: what the payload holds.
    #[serde(rename = "type")]
    pub kind: MessageType,
    /// Unique per message.
    pub id: String,
    /// On a reply, the `id` of the frame it answers. Left out of the JSON when
    /// absent, never written as null.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub re: Option<String>,
    /// Unix milliseconds.
    pub ts: u64,
    /// Who sent it.
    pub from: Source,
    pub payload: Payload,
}

impl Envelope {
    /// Read one frame of text. Never panics on any input: every problem comes
    /// back as a [`ProtocolError`] the caller can act on.
    pub fn decode(frame: &str) -> Result<Self, ProtocolError> {
        let value: Value = serde_json::from_str(frame)
            .map_err(|error| ProtocolError::InvalidJson(error.to_string()))?;
        Self::from_value(&value)
    }

    fn from_value(value: &Value) -> Result<Self, ProtocolError> {
        let Some(fields) = value.as_object() else {
            return Err(ProtocolError::NotAnObject);
        };

        // Checked before anything else, so a mistyped key such as `Type` is
        // reported as the extra field it is rather than as a missing `type`.
        for key in fields.keys() {
            if !ENVELOPE_FIELDS.contains(&key.as_str()) {
                return Err(ProtocolError::UnknownField(key.clone()));
            }
        }

        let wrong_type = |field: &'static str, expected: &'static str| ProtocolError::FieldType {
            field,
            expected,
        };
        let required = |name: &'static str| -> Result<&Value, ProtocolError> {
            fields.get(name).ok_or(ProtocolError::MissingField(name))
        };

        let version = required("v")?
            .as_i64()
            .ok_or_else(|| wrong_type("v", "an integer"))?;
        if version != i64::from(PROTOCOL_VERSION) {
            return Err(ProtocolError::UnsupportedVersion(version));
        }
        let type_name = required("type")?
            .as_str()
            .ok_or_else(|| wrong_type("type", "a string"))?;
        let id = required("id")?
            .as_str()
            .ok_or_else(|| wrong_type("id", "a string"))?
            .to_string();
        let ts = required("ts")?
            .as_u64()
            .ok_or_else(|| wrong_type("ts", "an integer"))?;
        let from = Source::parse(
            required("from")?
                .as_str()
                .ok_or_else(|| wrong_type("from", "a string"))?,
        )?;
        let payload = required("payload")?;
        if !payload.is_object() {
            return Err(wrong_type("payload", "an object"));
        }
        let re = match fields.get("re") {
            Some(value) => Some(
                value
                    .as_str()
                    .ok_or_else(|| wrong_type("re", "a string"))?
                    .to_string(),
            ),
            None => None,
        };

        let kind = MessageType::from_name(type_name);
        let payload = Payload::from_json(&kind, payload.clone())?;
        Ok(Self {
            v: PROTOCOL_VERSION,
            kind,
            id,
            re,
            ts,
            from,
            payload,
        })
    }

    /// Write this frame as one line of JSON.
    ///
    /// Refuses a frame no receiver would take: a `v` this build does not speak,
    /// an `Agent` rig name `Source::parse` would refuse — `Source::Agent("My
    /// PC")` would otherwise write `"from":"agent:My PC"`, which no `decode`
    /// takes back — a `payload` that does not belong to `kind`, and a payload
    /// holding a number that is not finite, which JSON would carry as `null`.
    pub fn encode(&self) -> Result<String, ProtocolError> {
        if self.v != PROTOCOL_VERSION {
            return Err(ProtocolError::UnsupportedVersion(i64::from(self.v)));
        }
        if let Source::Agent(rig) = &self.from {
            if !is_rig(rig) {
                return Err(ProtocolError::InvalidFrom(self.from.as_str().into_owned()));
            }
        }
        self.payload.check_type(&self.kind)?;
        self.payload.check_finite()?;
        serde_json::to_string(self).map_err(|error| ProtocolError::Encode(error.to_string()))
    }

    /// The `type` name when this build does not know it, so a caller can log
    /// what it ignored. `None` for every type v1 defines.
    pub fn unknown_type(&self) -> Option<&str> {
        match &self.kind {
            MessageType::Unknown(name) => Some(name),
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
