//! The `type` values and the payload shape PROTOCOL.md gives each of them.

use std::fmt;
use std::hint::black_box;

use hmac::{Hmac, Mac};
use serde::de::{DeserializeOwned, Error as _};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Map, Value};
use sha2::Sha256;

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

/// A flag that is only ever written as `true`: left out when it is not set, and
/// refused as `false` or null.
fn only_true<'de, D: Deserializer<'de>>(from: D) -> Result<bool, D::Error> {
    match bool::deserialize(from)? {
        true => Ok(true),
        false => Err(D::Error::custom(
            "a flag that is not true is left out, not sent as false",
        )),
    }
}

fn is_false(flag: &bool) -> bool {
    !flag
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
    /// `media.art`
    MediaArt,
    /// `audio.state`
    AudioState,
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
    /// `auth.challenge`
    AuthChallenge,
    /// `auth.proof`
    AuthProof,
    /// `pair.offer`
    PairOffer,
    /// `pair.answer`
    PairAnswer,
    /// `agent.link`
    AgentLink,
    /// `agent.pair`
    AgentPair,
    /// `time.now`
    TimeNow,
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
            Self::MediaArt => "media.art",
            Self::AudioState => "audio.state",
            Self::StatsSnapshot => "stats.snapshot",
            Self::EngineStatus => "engine.status",
            Self::DeckLayout => "deck.layout",
            Self::ActionRun => "action.run",
            Self::ActionResult => "action.result",
            Self::PomodoroState => "pomodoro.state",
            Self::PomodoroCommand => "pomodoro.command",
            Self::PowerCommand => "power.command",
            Self::AuthChallenge => "auth.challenge",
            Self::AuthProof => "auth.proof",
            Self::PairOffer => "pair.offer",
            Self::PairAnswer => "pair.answer",
            Self::AgentLink => "agent.link",
            Self::AgentPair => "agent.pair",
            Self::TimeNow => "time.now",
            Self::Error => "error",
            Self::Unknown(_) => "",
        }
    }

    /// Every type v1 uses, in the order of the table in PROTOCOL.md.
    pub fn known() -> [Self; 22] {
        [
            Self::Hello,
            Self::InputEvent,
            Self::MediaState,
            Self::MediaCommand,
            Self::MediaArt,
            Self::AudioState,
            Self::StatsSnapshot,
            Self::EngineStatus,
            Self::DeckLayout,
            Self::ActionRun,
            Self::ActionResult,
            Self::PomodoroState,
            Self::PomodoroCommand,
            Self::PowerCommand,
            Self::AuthChallenge,
            Self::AuthProof,
            Self::PairOffer,
            Self::PairAnswer,
            Self::AgentLink,
            Self::AgentPair,
            Self::TimeNow,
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
            "media.art" => Self::MediaArt,
            "audio.state" => Self::AudioState,
            "stats.snapshot" => Self::StatsSnapshot,
            "engine.status" => Self::EngineStatus,
            "deck.layout" => Self::DeckLayout,
            "action.run" => Self::ActionRun,
            "action.result" => Self::ActionResult,
            "pomodoro.state" => Self::PomodoroState,
            "pomodoro.command" => Self::PomodoroCommand,
            "power.command" => Self::PowerCommand,
            "auth.challenge" => Self::AuthChallenge,
            "auth.proof" => Self::AuthProof,
            "pair.offer" => Self::PairOffer,
            "pair.answer" => Self::PairAnswer,
            "agent.link" => Self::AgentLink,
            "agent.pair" => Self::AgentPair,
            "time.now" => Self::TimeNow,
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

/// Whether this is 32 bytes written as 64 lowercase hex characters, the one
/// form tokens, nonces and proofs take on the wire.
fn is_hex256(text: &str) -> bool {
    let hex = |byte: u8| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte);
    text.len() == 64 && text.bytes().all(hex)
}

/// Every byte is looked at, so the time says nothing about where two differ.
fn same_bytes(ours: &str, theirs: &str) -> bool {
    let (ours, theirs) = (ours.as_bytes(), theirs.as_bytes());
    if ours.len() != theirs.len() {
        return false;
    }
    let mut difference = 0u8;
    for (a, b) in ours.iter().zip(theirs) {
        difference |= black_box(a ^ b);
    }
    black_box(difference) == 0
}

/// A value that is always 64 lowercase hex characters. Anything else is
/// refused when it is made and when it is read from a frame, and the refusal
/// never repeats the value.
macro_rules! hex256 {
    ($(#[$about:meta])* $name:ident, $shown:expr) => {
        $(#[$about])*
        #[derive(Clone)]
        pub struct $name(String);

        impl $name {
            /// None unless `text` is 64 lowercase hex characters.
            pub fn new(text: impl Into<String>) -> Option<Self> {
                let text = text.into();
                is_hex256(&text).then_some(Self(text))
            }

            /// Written as lowercase hex.
            pub fn from_bytes(bytes: &[u8; 32]) -> Self {
                Self(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
            }
        }

        impl PartialEq for $name {
            fn eq(&self, other: &Self) -> bool {
                same_bytes(&self.0, &other.0)
            }
        }

        impl Eq for $name {}

        impl fmt::Debug for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                let shown: fn(&str) -> &str = $shown;
                write!(f, "{}({})", stringify!($name), shown(&self.0))
            }
        }

        impl Serialize for $name {
            fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
                serializer.serialize_str(&self.0)
            }
        }

        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: Deserializer<'de>>(from: D) -> Result<Self, D::Error> {
                let text = String::deserialize(from)?;
                Self::new(text).ok_or_else(|| {
                    D::Error::custom("expected 64 lowercase hex characters")
                })
            }
        }
    };
}

hex256!(
    /// The secret a device core and an agent share once they are paired.
    ///
    /// It is never shown: `{:?}` prints `Token(..)`, so a payload that holds
    /// one can go to a log. It crosses a link once, in `pair.offer`. After
    /// that each side proves it has it with [`proof`].
    Token,
    |_| ".."
);

hex256!(
    /// 32 random bytes one side makes up for one link, so that a proof for
    /// this link is worth nothing on another. Not a secret.
    Nonce,
    |text| text
);

hex256!(
    /// What [`proof`] gives. `==` looks at every byte.
    Proof,
    |_| ".."
);

impl Token {
    /// The secret itself, for `pair.offer` and the local config. Never log it.
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl Nonce {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// Which side a proof speaks for. The two never give the same proof, so one
/// side's cannot be sent back to it as the other's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Prover {
    Agent,
    Core,
}

/// Proof of holding the token, for one link: HMAC-SHA256 with the token's 64
/// characters as the key, over `sidething-v0 <agent|core> <core nonce> <agent
/// nonce>`, written as lowercase hex. PROTOCOL.md has a worked example.
pub fn proof(token: &Token, prover: Prover, core_nonce: &Nonce, agent_nonce: &Nonce) -> Proof {
    let side = match prover {
        Prover::Agent => "agent",
        Prover::Core => "core",
    };
    let message = format!("sidething-v0 {side} {} {}", core_nonce.0, agent_nonce.0);
    // HMAC takes a key of any length, so this cannot fail.
    let mut mac =
        Hmac::<Sha256>::new_from_slice(token.0.as_bytes()).expect("HMAC takes a key of any length");
    mac.update(message.as_bytes());
    let bytes: [u8; 32] = mac.finalize().into_bytes().into();
    Proof::from_bytes(&bytes)
}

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
    /// From a device core: its nonce for this link.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub nonce: Option<Nonce>,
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

/// `media.art` payload: one piece of a cover picture, from an agent to the core.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
pub struct MediaArtPayload {
    /// The picture's name, the same in every piece and in the `art_url` of
    /// the `media.state` that shows it.
    pub key: String,
    /// `image/jpeg` or `image/png`.
    pub mime: String,
    /// Which piece this is, from 0.
    pub part: u32,
    /// How many pieces the picture has.
    pub parts: u32,
    /// The piece's bytes in base64.
    pub data: String,
}

/// `audio.state` payload: how loud a PC's sound output is set.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct AudioStatePayload {
    /// The whole PC's output volume, 0 to 1.
    pub volume: f64,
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
    /// Set while a block that ended by itself is still waiting for input, so
    /// the UI can hold a full-screen notice. PROTOCOL.md: the device has no
    /// speaker, so the screen is the only way to say it. On the wire it is
    /// `true` or left out, never `false`.
    #[serde(
        default,
        deserialize_with = "only_true",
        skip_serializing_if = "is_false"
    )]
    pub block_done: bool,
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

/// `auth.challenge` payload: the agent's nonce, and its proof of the token.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct AuthChallengePayload {
    pub nonce: Nonce,
    pub proof: Proof,
}

/// `auth.proof` payload: the device core's proof of the token.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct AuthProofPayload {
    pub proof: Proof,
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

/// `agent.link` payload: how the core's link to one agent stands.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct AgentLinkPayload {
    /// The name the core's config gives the agent.
    pub rig: String,
    #[serde(flatten)]
    pub state: AgentLinkState,
}

/// The `state` of an `agent.link`, with the one field that comes with it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(tag = "state", rename_all = "snake_case")]
pub enum AgentLinkState {
    Connecting,
    Offline,
    /// The agent offered to pair. `offer` names this prompt.
    Pairing {
        offer: String,
        /// Accepting replaces the pairing the device has with this rig. On the
        /// wire it is `true` or left out.
        #[serde(
            default,
            deserialize_with = "only_true",
            skip_serializing_if = "is_false"
        )]
        replaces: bool,
    },
    Online,
    Attention {
        #[serde(deserialize_with = "named")]
        reason: AttentionReason,
    },
}

/// The `reason` of an `agent.link` whose `state` is `attention`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AttentionReason {
    NotPaired,
    PairedElsewhere,
    AgentUnavailable,
    PairingFailed,
    DeviceStorage,
}

/// `agent.pair` payload: the person's answer to the pairing prompt.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct AgentPairPayload {
    pub rig: String,
    /// The `offer` of the `agent.link` that asked.
    pub offer: String,
    pub accepted: bool,
}

/// `time.now` payload: what time it is, from the PC or from the device core.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
pub struct TimeNowPayload {
    /// Unix milliseconds.
    pub time_ms: u64,
    /// Minutes local time is ahead of UTC, negative west of it.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub utc_offset_min: Option<i32>,
    /// The time was not confirmed since the device started: it is the last
    /// time the core saved, or later. On the wire it is `true` or left out.
    #[serde(
        default,
        deserialize_with = "only_true",
        skip_serializing_if = "is_false"
    )]
    pub rough: bool,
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
    MediaArt(MediaArtPayload),
    AudioState(AudioStatePayload),
    StatsSnapshot(StatsSnapshotPayload),
    EngineStatus(EngineStatusPayload),
    DeckLayout(DeckLayoutPayload),
    ActionRun(ActionRunPayload),
    ActionResult(ActionResultPayload),
    PomodoroState(PomodoroStatePayload),
    PomodoroCommand(PomodoroCommandPayload),
    PowerCommand(PowerCommandPayload),
    AuthChallenge(AuthChallengePayload),
    AuthProof(AuthProofPayload),
    PairOffer(PairOfferPayload),
    PairAnswer(PairAnswerPayload),
    AgentLink(AgentLinkPayload),
    AgentPair(AgentPairPayload),
    TimeNow(TimeNowPayload),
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
            MessageType::MediaArt => Self::MediaArt(typed(&kind, value)?),
            MessageType::AudioState => Self::AudioState(typed(&kind, value)?),
            MessageType::StatsSnapshot => Self::StatsSnapshot(typed(&kind, value)?),
            MessageType::EngineStatus => Self::EngineStatus(typed(&kind, value)?),
            MessageType::DeckLayout => Self::DeckLayout(typed(&kind, value)?),
            MessageType::ActionRun => Self::ActionRun(typed(&kind, value)?),
            MessageType::ActionResult => Self::ActionResult(typed(&kind, value)?),
            MessageType::PomodoroState => Self::PomodoroState(typed(&kind, value)?),
            MessageType::PomodoroCommand => Self::PomodoroCommand(typed(&kind, value)?),
            MessageType::PowerCommand => Self::PowerCommand(typed(&kind, value)?),
            MessageType::AuthChallenge => Self::AuthChallenge(typed(&kind, value)?),
            MessageType::AuthProof => Self::AuthProof(typed(&kind, value)?),
            MessageType::PairOffer => Self::PairOffer(typed(&kind, value)?),
            MessageType::PairAnswer => Self::PairAnswer(typed(&kind, value)?),
            MessageType::AgentLink => Self::AgentLink(typed(&kind, value)?),
            MessageType::AgentPair => Self::AgentPair(typed(&kind, value)?),
            MessageType::TimeNow => Self::TimeNow(typed(&kind, value)?),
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
            Self::MediaArt(_) => MessageType::MediaArt,
            Self::AudioState(_) => MessageType::AudioState,
            Self::StatsSnapshot(_) => MessageType::StatsSnapshot,
            Self::EngineStatus(_) => MessageType::EngineStatus,
            Self::DeckLayout(_) => MessageType::DeckLayout,
            Self::ActionRun(_) => MessageType::ActionRun,
            Self::ActionResult(_) => MessageType::ActionResult,
            Self::PomodoroState(_) => MessageType::PomodoroState,
            Self::PomodoroCommand(_) => MessageType::PomodoroCommand,
            Self::PowerCommand(_) => MessageType::PowerCommand,
            Self::AuthChallenge(_) => MessageType::AuthChallenge,
            Self::AuthProof(_) => MessageType::AuthProof,
            Self::PairOffer(_) => MessageType::PairOffer,
            Self::PairAnswer(_) => MessageType::PairAnswer,
            Self::AgentLink(_) => MessageType::AgentLink,
            Self::AgentPair(_) => MessageType::AgentPair,
            Self::TimeNow(_) => MessageType::TimeNow,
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
            Self::MediaArt(_) => MessageType::MediaArt.wire_name(),
            Self::AudioState(_) => MessageType::AudioState.wire_name(),
            Self::StatsSnapshot(_) => MessageType::StatsSnapshot.wire_name(),
            Self::EngineStatus(_) => MessageType::EngineStatus.wire_name(),
            Self::DeckLayout(_) => MessageType::DeckLayout.wire_name(),
            Self::ActionRun(_) => MessageType::ActionRun.wire_name(),
            Self::ActionResult(_) => MessageType::ActionResult.wire_name(),
            Self::PomodoroState(_) => MessageType::PomodoroState.wire_name(),
            Self::PomodoroCommand(_) => MessageType::PomodoroCommand.wire_name(),
            Self::PowerCommand(_) => MessageType::PowerCommand.wire_name(),
            Self::AuthChallenge(_) => MessageType::AuthChallenge.wire_name(),
            Self::AuthProof(_) => MessageType::AuthProof.wire_name(),
            Self::PairOffer(_) => MessageType::PairOffer.wire_name(),
            Self::PairAnswer(_) => MessageType::PairAnswer.wire_name(),
            Self::AgentLink(_) => MessageType::AgentLink.wire_name(),
            Self::AgentPair(_) => MessageType::AgentPair.wire_name(),
            Self::TimeNow(_) => MessageType::TimeNow.wire_name(),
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
            Self::AudioState(audio) => finite("audio.state volume", Some(audio.volume)),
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
            | Self::MediaArt(_)
            | Self::DeckLayout(_)
            | Self::ActionRun(_)
            | Self::ActionResult(_)
            | Self::PomodoroState(_)
            | Self::PomodoroCommand(_)
            | Self::PowerCommand(_)
            | Self::AuthChallenge(_)
            | Self::AuthProof(_)
            | Self::PairOffer(_)
            | Self::PairAnswer(_)
            | Self::AgentLink(_)
            | Self::AgentPair(_)
            | Self::TimeNow(_)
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
            Self::MediaArt(payload) => payload.serialize(serializer),
            Self::AudioState(payload) => payload.serialize(serializer),
            Self::StatsSnapshot(payload) => payload.serialize(serializer),
            Self::EngineStatus(payload) => payload.serialize(serializer),
            Self::DeckLayout(payload) => payload.serialize(serializer),
            Self::ActionRun(payload) => payload.serialize(serializer),
            Self::ActionResult(payload) => payload.serialize(serializer),
            Self::PomodoroState(payload) => payload.serialize(serializer),
            Self::PomodoroCommand(payload) => payload.serialize(serializer),
            Self::PowerCommand(payload) => payload.serialize(serializer),
            Self::AuthChallenge(payload) => payload.serialize(serializer),
            Self::AuthProof(payload) => payload.serialize(serializer),
            Self::PairOffer(payload) => payload.serialize(serializer),
            Self::PairAnswer(payload) => payload.serialize(serializer),
            Self::AgentLink(payload) => payload.serialize(serializer),
            Self::AgentPair(payload) => payload.serialize(serializer),
            Self::TimeNow(payload) => payload.serialize(serializer),
            Self::Error(payload) => payload.serialize(serializer),
            Self::Unknown { value, .. } => value.serialize(serializer),
        }
    }
}
