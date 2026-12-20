//! The `type` values and the payload shape PROTOCOL.md gives each of them.

use serde::Serializer;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::ProtocolError;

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
    /// `error`
    Error,
    /// A `type` this build does not speak, name kept verbatim. PROTOCOL.md says
    /// unknown types are ignored and logged, so a newer sender never breaks an
    /// older receiver. The v2 `notify` and `companion.mood` land here too.
    Unknown(String),
}

impl MessageType {
    /// The name of this type on the wire. This match is exhaustive, so a new
    /// variant is a compile error until its name is added here.
    pub fn as_str(&self) -> &str {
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
            Self::Error => "error",
            Self::Unknown(name) => name,
        }
    }

    /// Every type v1 uses, in the order of the table in PROTOCOL.md.
    pub fn known() -> [Self; 13] {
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
            "error" => Self::Error,
            other => Self::Unknown(other.to_string()),
        }
    }

    /// Whether this build knows the shape of this type's payload.
    pub fn is_known(&self) -> bool {
        !matches!(self, Self::Unknown(_))
    }
}

impl Serialize for MessageType {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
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

/// `hello` payload: the first frame on a link.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct HelloPayload {
    pub role: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rig: Option<String>,
    pub version: String,
}

/// `input.event` payload: one dial or button move.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct InputEventPayload {
    pub control: Control,
    pub action: InputAction,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delta: Option<i64>,
}

/// `media.state` payload: what is playing now.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct MediaStatePayload {
    pub source: MediaSource,
    pub app: String,
    pub title: String,
    pub artist: String,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub playing: bool,
    pub can_seek: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub art_url: Option<String>,
}

/// `media.command` payload: ask an agent to drive a player.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct MediaCommandPayload {
    pub source: MediaSource,
    pub command: MediaCommandKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value: Option<f64>,
}

/// The `cpu` object of a `stats.snapshot`.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct CpuStats {
    pub usage_pct: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub power_w: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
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
    pub cpu: CpuStats,
    pub ram: RamStats,
    pub gpus: Vec<GpuStats>,
}

/// `engine.status` payload: the state of one engine plugin on one rig.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct EngineStatusPayload {
    pub rig: String,
    pub engine: EngineKind,
    pub up: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tokens_per_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prompt_tokens_total: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub predicted_tokens_total: Option<u64>,
}

/// One tile of a `deck.layout` page.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct DeckTile {
    pub id: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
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
    pub tiles: Vec<DeckTile>,
}

/// `deck.layout` payload: the deck, sent core to UI.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct DeckLayoutPayload {
    pub profile: String,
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
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// `pomodoro.state` payload: the running timer.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct PomodoroStatePayload {
    pub phase: PomodoroPhase,
    pub block_index: u64,
    pub blocks_total: u64,
    pub remaining_s: u64,
}

/// `pomodoro.command` payload: press a timer button.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct PomodoroCommandPayload {
    pub command: PomodoroCommandKind,
}

/// `power.command` payload: sleep, wake or shut down a rig.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct PowerCommandPayload {
    pub target_rig: String,
    pub command: PowerCommandKind,
}

/// `error` payload: something went wrong.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct ErrorPayload {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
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
    Error(ErrorPayload),
    /// The payload of a `type` this build does not know, kept exactly as it
    /// arrived so it can be logged or relayed.
    Unknown(Value),
}

impl Payload {
    /// Check a payload object against the shape PROTOCOL.md gives `kind`.
    /// Fields this build does not know about *inside* a known payload are
    /// accepted and ignored, so a newer sender does not break an older receiver.
    pub(crate) fn from_json(kind: &MessageType, value: Value) -> Result<Self, ProtocolError> {
        Ok(match kind {
            MessageType::Hello => Self::Hello(typed(kind, serde_json::from_value(value))?),
            MessageType::InputEvent => {
                Self::InputEvent(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::MediaState => {
                Self::MediaState(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::MediaCommand => {
                Self::MediaCommand(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::StatsSnapshot => {
                Self::StatsSnapshot(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::EngineStatus => {
                Self::EngineStatus(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::DeckLayout => {
                Self::DeckLayout(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::ActionRun => Self::ActionRun(typed(kind, serde_json::from_value(value))?),
            MessageType::ActionResult => {
                Self::ActionResult(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::PomodoroState => {
                Self::PomodoroState(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::PomodoroCommand => {
                Self::PomodoroCommand(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::PowerCommand => {
                Self::PowerCommand(typed(kind, serde_json::from_value(value))?)
            }
            MessageType::Error => Self::Error(typed(kind, serde_json::from_value(value))?),
            MessageType::Unknown(_) => Self::Unknown(value),
        })
    }
}

/// Turn a payload deserialisation failure into one that names the message type.
fn typed<T>(kind: &MessageType, result: Result<T, serde_json::Error>) -> Result<T, ProtocolError> {
    result.map_err(|error| ProtocolError::InvalidPayload {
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
            Self::Error(payload) => payload.serialize(serializer),
            Self::Unknown(value) => value.serialize(serializer),
        }
    }
}
