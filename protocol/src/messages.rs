//! The `type` values and the payload shape PROTOCOL.md gives each of them.

use std::fmt;
use std::hint::black_box;

use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Map, Value};

use crate::error::ProtocolError;

// serde reads a struct from an array and a named value from an object. These
// helpers hold a payload to the JSON shape PROTOCOL.md gives it.

/// An object, never an array.
fn object<'de, D: Deserializer<'de>, T: DeserializeOwned>(from: D) -> Result<T, D::Error> {
    let fields = Map::deserialize(from)?;
    T::deserialize(Value::Object(fields)).map_err(D::Error::custom)
}

/// A list of objects.
fn objects<'de, D: Deserializer<'de>, T: DeserializeOwned>(from: D) -> Result<Vec<T>, D::Error> {
    let items = Vec::<Map<String, Value>>::deserialize(from)?;
    let read = |fields| T::deserialize(Value::Object(fields)).map_err(D::Error::custom);
    items.into_iter().map(read).collect()
}

/// A named value, written as a string.
fn named<'de, D: Deserializer<'de>, T: DeserializeOwned>(from: D) -> Result<T, D::Error> {
    let name = String::deserialize(from)?;
    T::deserialize(Value::String(name)).map_err(D::Error::custom)
}

/// An optional field that is there: it must hold a value, not null.
fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(from: D) -> Result<Option<T>, D::Error> {
    T::deserialize(from).map(Some)
}

/// An optional object that is there.
fn present_object<'de, D: Deserializer<'de>, T: DeserializeOwned>(
    from: D,
) -> Result<Option<T>, D::Error> {
    object(from).map(Some)
}

/// The `type` field of an envelope.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MessageType {
    /// `hello`
    Hello,
    /// `input.event`
    InputEvent,
    /// `media.state`
    MediaState,
    /// `media.command`
    MediaCommand,
    /// `stats.snapshot`
    StatsSnapshot,
    /// `engine.status`
    EngineStatus,
    /// `deck.layout`
    DeckLayout,
    /// `action.run`
    ActionRun,
    /// `action.result`
    ActionResult,
    /// `pomodoro.state`
    PomodoroState,
    /// `pomodoro.command`
    PomodoroCommand,
    /// `power.command`
    PowerCommand,
    /// `pair.offer`
    PairOffer,
    /// `pair.answer`
    PairAnswer,
    /// `error`
    Error,
    /// A `type` this build does not speak, name kept verbatim. PROTOCOL.md says
    /// unknown types are ignored and logged, so a newer sender never breaks an
    /// older receiver. The v2 `notify` and `companion.mood` land here too.
    Unknown(String),
}

impl MessageType {
    /// The name of this type on the wire.
    pub fn as_str(&self) -> &str {
        match self {
            Self::Unknown(name) => name,
            known => known.wire_name(),
        }
    }

    /// The name of a known type; empty for `Unknown`, which carries its own.
    fn wire_name(&self) -> &'static str {
        match self {
            Self::Hello => "hello",
            Self::InputEvent => "input.event",
            Self::MediaState => "media.state",
            Self::MediaCommand => "media.command",
            Self::StatsSnapshot => "stats.snapshot",
            Self::EngineStatus => "engine.status",
            Self::DeckLayout => "deck.layout",
            Self::ActionRun => "action.run",
            Self::ActionResult => "action.result",
            Self::PomodoroState => "pomodoro.state",
            Self::PomodoroCommand => "pomodoro.command",
            Self::PowerCommand => "power.command",
            Self::PairOffer => "pair.offer",
            Self::PairAnswer => "pair.answer",
            Self::Error => "error",
            Self::Unknown(_) => "",
        }
    }

    /// Every type v1 uses, in the order of the table in PROTOCOL.md.
    pub fn known() -> [Self; 15] {
        [
            Self::Hello,
            Self::InputEvent,
            Self::MediaState,
            Self::MediaCommand,
            Self::StatsSnapshot,
            Self::EngineStatus,
            Self::DeckLayout,
            Self::ActionRun,
            Self::ActionResult,
            Self::PomodoroState,
            Self::PomodoroCommand,
            Self::PowerCommand,
            Self::PairOffer,
            Self::PairAnswer,
            Self::Error,
        ]
    }

    /// The type a `type` string names, or [`MessageType::Unknown`] for anything
    /// this build has not been told about.
    pub fn from_name(name: &str) -> Self {
        match name {
            "hello" => Self::Hello,
            "input.event" => Self::InputEvent,
            "media.state" => Self::MediaState,
            "media.command" => Self::MediaCommand,
            "stats.snapshot" => Self::StatsSnapshot,
            "engine.status" => Self::EngineStatus,
            "deck.layout" => Self::DeckLayout,
            "action.run" => Self::ActionRun,
            "action.result" => Self::ActionResult,
            "pomodoro.state" => Self::PomodoroState,
            "pomodoro.command" => Self::PomodoroCommand,
            "power.command" => Self::PowerCommand,
            "pair.offer" => Self::PairOffer,
            "pair.answer" => Self::PairAnswer,
            "error" => Self::Error,
            other => Self::Unknown(other.to_string()),
        }
    }

    /// Whether this build knows the shape of this type's payload.
    pub fn is_known(&self) -> bool {
        !matches!(self, Self::Unknown(_))
    }
}

/// The `control` of an `input.event`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Control {
    Dial,
    B1,
    B2,
    B3,
    B4,
    Settings,
    DialPress,
}

/// The `action` of an `input.event`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum InputAction {
    Turn,
    Press,
    Hold,
    Release,
}

/// Which media player a `media.state` describes or a `media.command` targets.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaSource {
    Spotify,
    Pc,
    Phone,
}

/// The `command` of a `media.command`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaCommandKind {
    PlayPause,
    Next,
    Prev,
    Seek,
    SkipSeconds,
    Volume,
}

/// Which engine an `engine.status` reports on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EngineKind {
    #[serde(rename = "llama.cpp")]
    LlamaCpp,
    Basalt,
    Strata,
}

/// The phase in a `pomodoro.state`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PomodoroPhase {
    Work,
    Break,
    Idle,
}

/// The `command` of a `pomodoro.command`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PomodoroCommandKind {
    Start,
    Pause,
    Skip,
    Reset,
}

/// The `command` of a `power.command`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PowerCommandKind {
    Sleep,
    Shutdown,
    Wake,
}

/// The secret a device core and an agent share once they are paired.
///
/// It is never shown: `{:?}` prints `Token(..)`, so a payload that holds one
/// can go to a log. Two tokens are compared without stopping at the first
/// byte that differs, so the time it takes says nothing about the secret.
#[derive(Clone, Deserialize, Serialize)]
#[serde(transparent)]
pub struct Token(String);

impl Token {
    pub fn new(secret: impl Into<String>) -> Self {
        Self(secret.into())
    }

    /// The secret itself, for the wire and the local config. Never log it.
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Token {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Token(..)")
    }
}

impl PartialEq for Token {
    /// The length is not a secret, the bytes are: every byte is looked at.
    fn eq(&self, other: &Self) -> bool {
        let (ours, theirs) = (self.0.as_bytes(), other.0.as_bytes());
        if ours.len() != theirs.len() {
            return false;
        }
        let mut difference = 0u8;
        for (a, b) in ours.iter().zip(theirs) {
            difference |= black_box(a ^ b);
        }
        black_box(difference) == 0
    }
}

impl Eq for Token {}

/// `hello` payload: the first frame on a link, and the server's answer to it.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct HelloPayload {
    pub role: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub rig: Option<String>,
    pub version: String,
    /// The shared token, from a device core that is paired with this agent.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub token: Option<Token>,
    /// In an agent's answer: the PC's clock, in Unix milliseconds.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub time_ms: Option<u64>,
    /// In an agent's answer: minutes the PC's local time is ahead of UTC.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub utc_offset_min: Option<i32>,
}

/// `input.event` payload: one dial or button move.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct InputEventPayload {
    #[serde(deserialize_with = "named")]
    pub control: Control,
    #[serde(deserialize_with = "named")]
    pub action: InputAction,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub delta: Option<i64>,
}

/// `media.state` payload: what is playing now.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct MediaStatePayload {
    #[serde(deserialize_with = "named")]
    pub source: MediaSource,
    pub app: String,
    pub title: String,
    pub artist: String,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub playing: bool,
    pub can_seek: bool,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub art_url: Option<String>,
}

/// `media.command` payload: ask an agent to drive a player.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct MediaCommandPayload {
    #[serde(deserialize_with = "named")]
    pub source: MediaSource,
    #[serde(deserialize_with = "named")]
    pub command: MediaCommandKind,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub value: Option<f64>,
}

/// The `cpu` object of a `stats.snapshot`.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct CpuStats {
    pub usage_pct: f64,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub power_w: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub temp_c: Option<f64>,
}

/// The `ram` object of a `stats.snapshot`.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct RamStats {
    pub used_mb: u64,
    pub total_mb: u64,
}

/// One entry of the `gpus` list of a `stats.snapshot`.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct GpuStats {
    pub name: String,
    pub usage_pct: f64,
    pub vram_used_mb: u64,
    pub vram_total_mb: u64,
    pub power_w: f64,
    pub temp_c: f64,
}

/// `stats.snapshot` payload: desktop or laptop stats for the deck and companion.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct StatsSnapshotPayload {
    pub rig: String,
    #[serde(deserialize_with = "object")]
    pub cpu: CpuStats,
    #[serde(deserialize_with = "object")]
    pub ram: RamStats,
    #[serde(deserialize_with = "objects")]
    pub gpus: Vec<GpuStats>,
}

/// `engine.status` payload: the state of one engine plugin on one rig.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct EngineStatusPayload {
    pub rig: String,
    #[serde(deserialize_with = "named")]
    pub engine: EngineKind,
    pub up: bool,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub model: Option<String>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub tokens_per_s: Option<f64>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub prompt_tokens_total: Option<u64>,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub predicted_tokens_total: Option<u64>,
}

/// One tile of a `deck.layout` page.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct DeckTile {
    pub id: String,
    pub label: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub icon: Option<String>,
    #[serde(
        default,
        deserialize_with = "present_object",
        skip_serializing_if = "Option::is_none"
    )]
    pub live: Option<LiveField>,
    pub action_id: String,
}

/// The `live` object of a tile: which running value the label follows.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct LiveField {
    pub source: String,
    pub field: String,
}

/// One page of a `deck.layout`.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct DeckPage {
    pub name: String,
    #[serde(deserialize_with = "objects")]
    pub tiles: Vec<DeckTile>,
}

/// `deck.layout` payload: the deck, sent core to UI.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct DeckLayoutPayload {
    pub profile: String,
    #[serde(deserialize_with = "objects")]
    pub pages: Vec<DeckPage>,
}

/// `action.run` payload: run this action now.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct ActionRunPayload {
    pub action_id: String,
}

/// `action.result` payload: the outcome of an `action.run`.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct ActionResultPayload {
    pub action_id: String,
    pub ok: bool,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub message: Option<String>,
}

/// `pomodoro.state` payload: the running timer.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct PomodoroStatePayload {
    #[serde(deserialize_with = "named")]
    pub phase: PomodoroPhase,
    pub block_index: u64,
    pub blocks_total: u64,
    pub remaining_s: u64,
}

/// `pomodoro.command` payload: press a timer button.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct PomodoroCommandPayload {
    #[serde(deserialize_with = "named")]
    pub command: PomodoroCommandKind,
}

/// `power.command` payload: sleep, wake or shut down a rig.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct PowerCommandPayload {
    pub target_rig: String,
    #[serde(deserialize_with = "named")]
    pub command: PowerCommandKind,
}

/// `pair.offer` payload: an agent with no token offers one to a device core.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct PairOfferPayload {
    pub rig: String,
    pub token: Token,
}

/// `pair.answer` payload: whether the person at the device took the offer.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct PairAnswerPayload {
    pub accepted: bool,
}

/// `error` payload: something went wrong.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct ErrorPayload {
    pub code: String,
    pub message: String,
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub re: Option<String>,
}

/// The decoded `payload` object: typed for the types v1 uses, raw otherwise.
#[derive(Debug, Clone, PartialEq)]
pub enum Payload {
    Hello(HelloPayload),
    InputEvent(InputEventPayload),
    MediaState(MediaStatePayload),
    MediaCommand(MediaCommandPayload),
    StatsSnapshot(StatsSnapshotPayload),
    EngineStatus(EngineStatusPayload),
    DeckLayout(DeckLayoutPayload),
    ActionRun(ActionRunPayload),
    ActionResult(ActionResultPayload),
    PomodoroState(PomodoroStatePayload),
    PomodoroCommand(PomodoroCommandPayload),
    PowerCommand(PowerCommandPayload),
    PairOffer(PairOfferPayload),
    PairAnswer(PairAnswerPayload),
    Error(ErrorPayload),
    /// A `type` this build does not know, kept as it arrived so it can be logged
    /// or relayed.
    Unknown {
        name: String,
        value: Value,
    },
}

impl Payload {
    /// Check a payload object against the shape PROTOCOL.md gives `kind`. Fields
    /// this build does not know are ignored, so a newer sender still works.
    pub(crate) fn from_json(kind: MessageType, value: Value) -> Result<Self, ProtocolError> {
        Ok(match kind {
            MessageType::Hello => Self::Hello(typed(&kind, value)?),
            MessageType::InputEvent => Self::InputEvent(typed(&kind, value)?),
            MessageType::MediaState => Self::MediaState(typed(&kind, value)?),
            MessageType::MediaCommand => Self::MediaCommand(typed(&kind, value)?),
            MessageType::StatsSnapshot => Self::StatsSnapshot(typed(&kind, value)?),
            MessageType::EngineStatus => Self::EngineStatus(typed(&kind, value)?),
            MessageType::DeckLayout => Self::DeckLayout(typed(&kind, value)?),
            MessageType::ActionRun => Self::ActionRun(typed(&kind, value)?),
            MessageType::ActionResult => Self::ActionResult(typed(&kind, value)?),
            MessageType::PomodoroState => Self::PomodoroState(typed(&kind, value)?),
            MessageType::PomodoroCommand => Self::PomodoroCommand(typed(&kind, value)?),
            MessageType::PowerCommand => Self::PowerCommand(typed(&kind, value)?),
            MessageType::PairOffer => Self::PairOffer(typed(&kind, value)?),
            MessageType::PairAnswer => Self::PairAnswer(typed(&kind, value)?),
            MessageType::Error => Self::Error(typed(&kind, value)?),
            MessageType::Unknown(name) => Self::Unknown { name, value },
        })
    }

    /// The message type this payload belongs to.
    pub fn message_type(&self) -> MessageType {
        match self {
            Self::Hello(_) => MessageType::Hello,
            Self::InputEvent(_) => MessageType::InputEvent,
            Self::MediaState(_) => MessageType::MediaState,
            Self::MediaCommand(_) => MessageType::MediaCommand,
            Self::StatsSnapshot(_) => MessageType::StatsSnapshot,
            Self::EngineStatus(_) => MessageType::EngineStatus,
            Self::DeckLayout(_) => MessageType::DeckLayout,
            Self::ActionRun(_) => MessageType::ActionRun,
            Self::ActionResult(_) => MessageType::ActionResult,
            Self::PomodoroState(_) => MessageType::PomodoroState,
            Self::PomodoroCommand(_) => MessageType::PomodoroCommand,
            Self::PowerCommand(_) => MessageType::PowerCommand,
            Self::PairOffer(_) => MessageType::PairOffer,
            Self::PairAnswer(_) => MessageType::PairAnswer,
            Self::Error(_) => MessageType::Error,
            Self::Unknown { name, .. } => MessageType::Unknown(name.clone()),
        }
    }

    /// The `type` text on the wire.
    pub(crate) fn type_name(&self) -> &str {
        match self {
            Self::Unknown { name, .. } => name,
            Self::Hello(_) => MessageType::Hello.wire_name(),
            Self::InputEvent(_) => MessageType::InputEvent.wire_name(),
            Self::MediaState(_) => MessageType::MediaState.wire_name(),
            Self::MediaCommand(_) => MessageType::MediaCommand.wire_name(),
            Self::StatsSnapshot(_) => MessageType::StatsSnapshot.wire_name(),
            Self::EngineStatus(_) => MessageType::EngineStatus.wire_name(),
            Self::DeckLayout(_) => MessageType::DeckLayout.wire_name(),
            Self::ActionRun(_) => MessageType::ActionRun.wire_name(),
            Self::ActionResult(_) => MessageType::ActionResult.wire_name(),
            Self::PomodoroState(_) => MessageType::PomodoroState.wire_name(),
            Self::PomodoroCommand(_) => MessageType::PomodoroCommand.wire_name(),
            Self::PowerCommand(_) => MessageType::PowerCommand.wire_name(),
            Self::PairOffer(_) => MessageType::PairOffer.wire_name(),
            Self::PairAnswer(_) => MessageType::PairAnswer.wire_name(),
            Self::Error(_) => MessageType::Error.wire_name(),
        }
    }

    /// Refuse a payload `decode` would not take back.
    pub(crate) fn check_writable(&self) -> Result<(), ProtocolError> {
        // serde_json writes NaN and infinity as `null`.
        let finite = |field: &str, value: Option<f64>| match value {
            Some(value) if !value.is_finite() => Err(ProtocolError::Encode(format!(
                "`{field}` is {value}, which JSON cannot hold"
            ))),
            _ => Ok(()),
        };
        match self {
            Self::MediaCommand(command) => finite("media.command value", command.value),
            Self::EngineStatus(engine) => finite("engine.status tokens_per_s", engine.tokens_per_s),
            Self::StatsSnapshot(stats) => {
                finite("stats.snapshot cpu.usage_pct", Some(stats.cpu.usage_pct))?;
                finite("stats.snapshot cpu.power_w", stats.cpu.power_w)?;
                finite("stats.snapshot cpu.temp_c", stats.cpu.temp_c)?;
                for (index, gpu) in stats.gpus.iter().enumerate() {
                    let field = |name: &str| format!("stats.snapshot gpus[{index}].{name}");
                    finite(&field("usage_pct"), Some(gpu.usage_pct))?;
                    finite(&field("power_w"), Some(gpu.power_w))?;
                    finite(&field("temp_c"), Some(gpu.temp_c))?;
                }
                Ok(())
            }
            Self::Unknown { name, .. } if MessageType::from_name(name).is_known() => {
                Err(ProtocolError::Encode(format!(
                    "`{name}` is a known type, so it needs its typed payload"
                )))
            }
            Self::Unknown { name, value } if !value.is_object() => Err(ProtocolError::Encode(
                format!("the payload of `{name}` must be an object"),
            )),
            // Listed, so a new payload with an `f64` is not forgotten.
            Self::Hello(_)
            | Self::InputEvent(_)
            | Self::MediaState(_)
            | Self::DeckLayout(_)
            | Self::ActionRun(_)
            | Self::ActionResult(_)
            | Self::PomodoroState(_)
            | Self::PomodoroCommand(_)
            | Self::PowerCommand(_)
            | Self::PairOffer(_)
            | Self::PairAnswer(_)
            | Self::Error(_)
            | Self::Unknown { .. } => Ok(()),
        }
    }
}

/// Read a typed payload, naming the message type when it does not fit.
fn typed<T: DeserializeOwned>(kind: &MessageType, value: Value) -> Result<T, ProtocolError> {
    serde_json::from_value(value).map_err(|error| ProtocolError::InvalidPayload {
        kind: kind.as_str().to_string(),
        reason: error.to_string(),
    })
}

impl Serialize for Payload {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::Hello(payload) => payload.serialize(serializer),
            Self::InputEvent(payload) => payload.serialize(serializer),
            Self::MediaState(payload) => payload.serialize(serializer),
            Self::MediaCommand(payload) => payload.serialize(serializer),
            Self::StatsSnapshot(payload) => payload.serialize(serializer),
            Self::EngineStatus(payload) => payload.serialize(serializer),
            Self::DeckLayout(payload) => payload.serialize(serializer),
            Self::ActionRun(payload) => payload.serialize(serializer),
            Self::ActionResult(payload) => payload.serialize(serializer),
            Self::PomodoroState(payload) => payload.serialize(serializer),
            Self::PomodoroCommand(payload) => payload.serialize(serializer),
            Self::PowerCommand(payload) => payload.serialize(serializer),
            Self::PairOffer(payload) => payload.serialize(serializer),
            Self::PairAnswer(payload) => payload.serialize(serializer),
            Self::Error(payload) => payload.serialize(serializer),
            Self::Unknown { value, .. } => value.serialize(serializer),
        }
    }
}
