/**
 * The wire protocol's frames, as `protocol/PROTOCOL.md` and `protocol/messages.schema.json` give
 * them, and the check that a frame has the shape it should. Nothing in the UI but `fromProtocol.ts`
 * and `toProtocol.ts` may use these: the screens take the shapes in `src/data/types.ts`.
 *
 * The schema file covers the envelope only. The payloads come from the table in PROTOCOL.md, and
 * the test reads every frame in `protocol/fixtures`, so a change there shows here.
 */

export interface Hello {
  role: string;
  rig?: string;
  version: string;
  nonce?: string;
  time_ms?: number;
  utc_offset_min?: number;
}
export interface InputEvent {
  control: "dial" | "b1" | "b2" | "b3" | "b4" | "settings" | "dial_press";
  action: "turn" | "press" | "hold" | "release";
  delta?: number;
}
export type MediaSource = "spotify" | "pc" | "phone";
export interface MediaState {
  source: MediaSource;
  app: string;
  title: string;
  artist: string;
  position_ms: number;
  duration_ms: number;
  playing: boolean;
  can_seek: boolean;
  art_url?: string;
}
/** How loud a PC's sound output is set. The PC's own, so it comes whether or not anything plays. */
export interface AudioState {
  /** 0 to 1. */
  volume: number;
}
/** One piece of a cover picture. It goes from an agent to the core, never to the UI. */
export interface MediaArt {
  key: string;
  mime: string;
  part: number;
  parts: number;
  data: string;
}
export interface MediaCommand {
  source: MediaSource;
  command: "play_pause" | "next" | "prev" | "seek" | "skip_seconds" | "volume";
  value?: number;
}
export interface CpuStats {
  usage_pct: number;
  power_w?: number;
  temp_c?: number;
}
export interface RamStats {
  used_mb: number;
  total_mb: number;
}
export interface GpuStats {
  name: string;
  usage_pct: number;
  vram_used_mb: number;
  vram_total_mb: number;
  power_w: number;
  temp_c: number;
}
export interface StatsSnapshot {
  rig: string;
  cpu: CpuStats;
  ram: RamStats;
  gpus: GpuStats[];
}
export type EngineKind = "llama.cpp" | "basalt" | "strata";
export interface EngineStatus {
  rig: string;
  engine: EngineKind;
  up: boolean;
  model?: string;
  tokens_per_s?: number;
  prompt_tokens_total?: number;
  predicted_tokens_total?: number;
}
export interface LiveField {
  source: string;
  field: string;
}
export interface LayoutTile {
  id: string;
  label: string;
  icon?: string;
  live?: LiveField;
  action_id: string;
}
export interface LayoutPage {
  name: string;
  tiles: LayoutTile[];
}
export interface DeckLayout {
  profile: string;
  pages: LayoutPage[];
}
export interface ActionRun {
  action_id: string;
}
export interface ActionResult {
  action_id: string;
  ok: boolean;
  message?: string;
}
export interface PomodoroState {
  phase: "work" | "break" | "idle";
  /** Counted from 0. `blocks_total` means that the last block has ended. */
  block_index: number;
  blocks_total: number;
  remaining_s: number;
  /** Never sent as false. */
  block_done?: true;
}
export interface PomodoroCommand {
  command: "start" | "pause" | "skip" | "reset";
}
export interface Notify {
  app: string;
  title: string;
  body: string;
  ts: number;
}
export interface PowerCommand {
  target_rig: string;
  command: "sleep" | "shutdown" | "wake";
}
export interface AuthChallenge {
  nonce: string;
  proof: string;
}
export interface AuthProof {
  proof: string;
}
export interface PairOffer {
  rig: string;
  token: string;
}
export interface PairAnswer {
  accepted: boolean;
}
export type AttentionReason = "not_paired" | "paired_elsewhere" | "agent_unavailable" | "pairing_failed" | "device_storage";
export type AgentLink = { rig: string } & (
  | { state: "connecting" | "offline" | "online" }
  /** `replaces` is never sent as false. */
  | { state: "pairing"; offer: string; replaces?: true }
  | { state: "attention"; reason: AttentionReason }
);
export interface AgentPair {
  rig: string;
  offer: string;
  accepted: boolean;
}
export interface CompanionMood {
  state: "idle" | "working" | "hot" | "sleeping" | "cheer" | "alert";
}
export interface TimeNow {
  /** Unix milliseconds. */
  time_ms: number;
  /** Minutes local time is ahead of UTC. Left out when the sender cannot tell. */
  utc_offset_min?: number;
  /** The time is behind by however long the device was without power. Never sent as false. */
  rough?: true;
}
export interface ProtocolError {
  code: string;
  message: string;
  re?: string;
}

/** Every message type in the schema, with its payload. */
export interface Payloads {
  hello: Hello;
  "input.event": InputEvent;
  "media.state": MediaState;
  "media.command": MediaCommand;
  "media.art": MediaArt;
  "audio.state": AudioState;
  "stats.snapshot": StatsSnapshot;
  "engine.status": EngineStatus;
  "deck.layout": DeckLayout;
  "action.run": ActionRun;
  "action.result": ActionResult;
  "pomodoro.state": PomodoroState;
  "pomodoro.command": PomodoroCommand;
  notify: Notify;
  "power.command": PowerCommand;
  "auth.challenge": AuthChallenge;
  "auth.proof": AuthProof;
  "pair.offer": PairOffer;
  "pair.answer": PairAnswer;
  "agent.link": AgentLink;
  "agent.pair": AgentPair;
  "companion.mood": CompanionMood;
  "time.now": TimeNow;
  error: ProtocolError;
}
export type MessageType = keyof Payloads;

/** One message on the wire. */
export type FrameOf<T extends MessageType> = {
  v: 0;
  type: T;
  id: string;
  /** The `id` of the frame this one answers. */
  re?: string;
  /** Unix milliseconds. */
  ts: number;
  /** "device", "ui" or "agent:<rig>". */
  from: string;
  payload: Payloads[T];
};
export type Frame = { [T in MessageType]: FrameOf<T> }[MessageType];

type Check = (value: unknown) => boolean;
type Optional<T> = { [K in keyof T]-?: Record<never, never> extends Pick<T, K> ? K : never }[keyof T];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text: Check = (value) => typeof value === "string";
const flag: Check = (value) => typeof value === "boolean";
const onlyTrue: Check = (value) => value === true;
const number: Check = (value) => typeof value === "number" && Number.isFinite(value);
const integer: Check = (value) => Number.isInteger(value);
/** A whole number from 0 up. */
const count: Check = (value) => Number.isInteger(value) && (value as number) >= 0;
/** A token, a nonce or a proof. */
const hex256: Check = (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const oneOf =
  <T extends string>(...names: T[]): Check =>
  (value) => (names as unknown[]).includes(value);
const listOf =
  (check: Check): Check =>
  (value) => Array.isArray(value) && value.every(check);

/**
 * An object with these fields. The types make sure that none is forgotten and that the optional ones
 * are the ones that are optional. An optional field is left out, never null, and a field that is not
 * known is let through, so a newer sender still works.
 */
const shape =
  <T>(required: Record<Exclude<keyof T, Optional<T>>, Check>, optional: Record<Optional<T>, Check>): Check =>
  (value) =>
    isObject(value) &&
    Object.entries<Check>(required).every(([name, check]) => check(value[name])) &&
    Object.entries<Check>(optional).every(([name, check]) => !Object.hasOwn(value, name) || check(value[name]));

const link: Check = (value) => {
  if (!isObject(value) || !text(value.rig)) return false;
  switch (value.state) {
    case "connecting":
    case "offline":
    case "online":
      return true;
    case "pairing":
      return text(value.offer) && (!Object.hasOwn(value, "replaces") || onlyTrue(value.replaces));
    case "attention":
      return oneOf<AttentionReason>("not_paired", "paired_elsewhere", "agent_unavailable", "pairing_failed", "device_storage")(value.reason);
    default:
      return false;
  }
};

const source = oneOf<MediaSource>("spotify", "pc", "phone");

const PAYLOADS: { [T in MessageType]: Check } = {
  hello: shape<Hello>({ role: text, version: text }, { rig: text, nonce: hex256, time_ms: count, utc_offset_min: integer }),
  "input.event": shape<InputEvent>(
    { control: oneOf<InputEvent["control"]>("dial", "b1", "b2", "b3", "b4", "settings", "dial_press"), action: oneOf<InputEvent["action"]>("turn", "press", "hold", "release") },
    { delta: integer },
  ),
  "media.state": shape<MediaState>(
    { source, app: text, title: text, artist: text, position_ms: count, duration_ms: count, playing: flag, can_seek: flag },
    { art_url: text },
  ),
  "media.command": shape<MediaCommand>(
    { source, command: oneOf<MediaCommand["command"]>("play_pause", "next", "prev", "seek", "skip_seconds", "volume") },
    { value: number },
  ),
  "media.art": shape<MediaArt>({ key: text, mime: text, part: count, parts: count, data: text }, {}),
  "audio.state": shape<AudioState>({ volume: number }, {}),
  "stats.snapshot": shape<StatsSnapshot>(
    {
      rig: text,
      cpu: shape<CpuStats>({ usage_pct: number }, { power_w: number, temp_c: number }),
      ram: shape<RamStats>({ used_mb: count, total_mb: count }, {}),
      gpus: listOf(shape<GpuStats>({ name: text, usage_pct: number, vram_used_mb: count, vram_total_mb: count, power_w: number, temp_c: number }, {})),
    },
    {},
  ),
  "engine.status": shape<EngineStatus>(
    { rig: text, engine: oneOf<EngineKind>("llama.cpp", "basalt", "strata"), up: flag },
    { model: text, tokens_per_s: number, prompt_tokens_total: count, predicted_tokens_total: count },
  ),
  "deck.layout": shape<DeckLayout>(
    {
      profile: text,
      pages: listOf(
        shape<LayoutPage>(
          {
            name: text,
            tiles: listOf(
              shape<LayoutTile>({ id: text, label: text, action_id: text }, { icon: text, live: shape<LiveField>({ source: text, field: text }, {}) }),
            ),
          },
          {},
        ),
      ),
    },
    {},
  ),
  "action.run": shape<ActionRun>({ action_id: text }, {}),
  "action.result": shape<ActionResult>({ action_id: text, ok: flag }, { message: text }),
  "pomodoro.state": shape<PomodoroState>(
    { phase: oneOf<PomodoroState["phase"]>("work", "break", "idle"), block_index: count, blocks_total: count, remaining_s: count },
    { block_done: onlyTrue },
  ),
  "pomodoro.command": shape<PomodoroCommand>({ command: oneOf<PomodoroCommand["command"]>("start", "pause", "skip", "reset") }, {}),
  notify: shape<Notify>({ app: text, title: text, body: text, ts: integer }, {}),
  "power.command": shape<PowerCommand>({ target_rig: text, command: oneOf<PowerCommand["command"]>("sleep", "shutdown", "wake") }, {}),
  "auth.challenge": shape<AuthChallenge>({ nonce: hex256, proof: hex256 }, {}),
  "auth.proof": shape<AuthProof>({ proof: hex256 }, {}),
  "pair.offer": shape<PairOffer>({ rig: text, token: hex256 }, {}),
  "pair.answer": shape<PairAnswer>({ accepted: flag }, {}),
  "agent.link": link,
  "agent.pair": shape<AgentPair>({ rig: text, offer: text, accepted: flag }, {}),
  "companion.mood": shape<CompanionMood>({ state: oneOf<CompanionMood["state"]>("idle", "working", "hot", "sleeping", "cheer", "alert") }, {}),
  "time.now": shape<TimeNow>({ time_ms: count }, { utc_offset_min: integer, rough: onlyTrue }),
  error: shape<ProtocolError>({ code: text, message: text }, { re: text }),
};

/** Every message type there is. The test holds this list to the schema's. */
export const MESSAGE_TYPES = Object.keys(PAYLOADS) as MessageType[];

const ENVELOPE: Record<string, Check> = {
  v: (value) => value === 0,
  type: text,
  id: text,
  ts: count,
  from: (value) => typeof value === "string" && /^(device|ui|agent:[a-z0-9-]+)$/.test(value),
  payload: isObject,
};

/**
 * What came in: a frame, a type this UI does not know (to be ignored and logged, never an error), or
 * something that is no valid frame and why. The reason never repeats a value from the frame, so it
 * can be logged.
 */
export type Read = { ok: true; frame: Frame } | { ok: true; ignored: string } | { ok: false; why: string };

/** Reads one text frame from the socket. Never throws. */
export function readFrame(raw: string): Read {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, why: "not JSON" };
  }
  if (!isObject(value)) return { ok: false, why: "not an object" };
  for (const [name, check] of Object.entries(ENVELOPE)) if (!check(value[name])) return { ok: false, why: `bad envelope: ${name}` };
  if (Object.hasOwn(value, "re") && !text(value.re)) return { ok: false, why: "bad envelope: re" };
  if (Object.keys(value).some((name) => name !== "re" && !Object.hasOwn(ENVELOPE, name))) return { ok: false, why: "bad envelope: unknown field" };
  const type = value.type as string;
  if (!Object.hasOwn(PAYLOADS, type)) return { ok: true, ignored: type };
  if (!PAYLOADS[type as MessageType](value.payload)) return { ok: false, why: `bad payload: ${type}` };
  return { ok: true, frame: value as unknown as Frame };
}
