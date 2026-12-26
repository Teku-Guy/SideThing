import { endTime, movedOn } from "../data/clock";
import { splitPages } from "../data/deck";
import type { ClockReading, DeckTile, LinkReason, LinkState, Phase, SampleData } from "../data/types";
import { DONE } from "../data/words";
import { isCoverPath, normalise } from "./normalise";
import { ANSWER_SHOWN_SEC } from "./playback";
import type { ActionResult, AgentLink, DeckLayout, EngineKind, EngineStatus, Frame, LayoutTile, MediaState, PomodoroState, StatsSnapshot } from "./protocol";
import { ASK_AFTER_SEC, TURN_SEC } from "./timer";

/**
 * From the wire protocol to what the screens show. Two pure steps, with the time handed in:
 * `receive()` keeps what each frame said, and `toSampleData()` makes the UI's data out of all of it,
 * through `normalise()`. `useCore.ts` opens the socket and calls them when the address says `?core=`;
 * without it the screens run on the stand-in (`useStandIn.ts`).
 *
 * Every message of the protocol, and whether the UI has a place for it:
 *
 * | Message | Way | In the UI |
 * | --- | --- | --- |
 * | `hello` | ui -> core | No place needed. The connection sends it first; the core does not answer it |
 * | `input.event` | core -> ui | No. The page hears the keys itself (`input.ts`) |
 * | `input.event` | ui -> core | Not sent. See `toProtocol.ts` |
 * | `media.state` | in | Yes: `media`. `can_seek` only stops a seek from being sent; `art_url` is the cover when it is the core's `/art/<key>` |
 * | `audio.state` | in | Yes: `media.volume`, the PC's volume, with or without a player. Without one the volume is not known |
 * | `media.command` | out | Yes, but not the volume |
 * | `stats.snapshot` | in | Yes: `stats`. The CPU's `power_w` and `temp_c` have no place |
 * | `engine.status` | in | Yes: `stats.engines`. The token totals have no place |
 * | `deck.layout` | in | Yes: `deck.pages`. `profile` and a tile's `live` have no place. GAP: a tile does not say whether it needs a full hold, nor what its action does, so EVERY tile asks for the hold, see `deck()` |
 * | `action.run` | out | Yes: a tile that runs |
 * | `action.result` | in | Yes: the tile's `status` and `message` |
 * | `pomodoro.state` | in | In part. GAP: the core has a fixed list of blocks and the UI a loop of two lengths with no end. The round, the lengths and whether it runs are worked out, see `timer()` |
 * |  |  | GAP: it does not say the two lengths, how much work was done, or that the session is meant to go on. `block_done` becomes the changeover notice |
 * | `pomodoro.command` | out | In part, see `toProtocol.ts` |
 * | `notify` | in | No |
 * | `power.command` | core -> agent | Not on this link |
 * | `auth.challenge`, `auth.proof`, `pair.offer`, `pair.answer` | core <-> agent | Not on this link |
 * | `agent.link` | in | Yes: `pcOn`, `link` and `linkReason`, see `linkShown()`. `offer` and `replaces` are the pairing prompt, see `pairPrompt()` in `core.ts` |
 * | `agent.pair` | out | Yes: the answer to the pairing prompt, see `pairAnswer()` in `core.ts` |
 * | `companion.mood` | in | No. The buddy works its mood out itself (`mascots/mood.ts`) |
 * | `time.now` | in | Yes: `clock`, see `clockShown()`. A `rough` one, or one with no offset ever heard, gives no clock |
 * | `error` | in | No |
 *
 * GAP: the protocol does not say how often `stats.snapshot`, `engine.status` and `media.state` come,
 * or when one of them is too old. The UI's own rule is `STALE_MS`.
 *
 * The time of day comes from the core as `time.now`: after the UI's `hello`, every time a PC set the
 * core's clock, and once a minute. The device has no clock that keeps the time while it is off, so
 * this is the only time of day there is. `receive()` keeps the last one with the moment it arrived,
 * and `clockShown()` counts on from it, so the clock goes on while the PC is off and a missed frame
 * costs nothing. A `rough` time is the one the core saved before it lost power, and is behind by
 * however long that was: it is never shown as the time of day. With no `time.now`, only a rough one,
 * or no offset ever heard, the data has no `clock`: no screen shows one, the timer says no end time
 * and the greeting is not by the time of day.
 */

/** How many readings a sparkline keeps. */
const HISTORY = 30;
/** The core sends the timer once a second while it runs, so a longer silence means that it does not. */
export const SILENT_MS = 2500;
/** The protocol promises no answer to a run, so the UI gives up on one after this long. */
export const NO_ANSWER_MS = 10_000;
/** After this long without a frame, what the last one said is no longer true: the readings are not known and the track stands still. */
export const STALE_MS = 10_000;
/** A block's first frame has its whole length in it, less a second or two at most. */
const FIRST_FRAME_SEC = 2;

interface RigStats {
  atMs: number;
  snapshot: StatsSnapshot;
  cpu: readonly number[];
  ram: readonly number[];
  gpus: readonly (readonly number[])[];
}
interface Media {
  /** Who sent it: "device", or "agent:<rig>". */
  from: string;
  state: MediaState;
  atMs: number;
}
interface Timer {
  state: PomodoroState;
  atMs: number;
  /** What the frames have shown of each block, by its index: its kind, and its length if they showed it begin. */
  seen: ReadonlyMap<number, { kind?: Phase; minutes?: number }>;
}
/** The last `time.now` that counts. */
interface Time {
  timeMs: number;
  /** The last offset heard. A frame that leaves it out keeps the one before. */
  utcOffsetMin?: number;
  rough: boolean;
  atMs: number;
}
interface Run {
  sentMs: number;
  answer?: ActionResult & { atMs: number };
}

/**
 * All that is known on one connection to the core, and the little the UI keeps itself: the open
 * page, the recent tiles and the runs that wait. A new connection begins again from `NOTHING_YET`.
 */
export interface Session {
  links: ReadonlyMap<string, AgentLink>;
  /** When a stats, engine or media frame last came from each sender. */
  heard: ReadonlyMap<string, number>;
  /** The last state of every player, by its sender and source. */
  media: ReadonlyMap<string, Media>;
  /** The last volume of every PC, by its sender, the newest last. */
  audio: ReadonlyMap<string, number>;
  stats: ReadonlyMap<string, RigStats>;
  engines: ReadonlyMap<string, ReadonlyMap<EngineKind, { status: EngineStatus; atMs: number }>>;
  deck: DeckLayout | null;
  timer: Timer | null;
  time: Time | null;
  /** By `action_id`. */
  runs: ReadonlyMap<string, Run>;
  page: number;
  recent: readonly string[];
}

export const NOTHING_YET: Session = {
  links: new Map(), heard: new Map(), media: new Map(), audio: new Map(), stats: new Map(), engines: new Map(), deck: null, timer: null, time: null, runs: new Map(), page: 0, recent: [],
};

const withKey = <K, V>(map: ReadonlyMap<K, V> | undefined, key: K, value: V): ReadonlyMap<K, V> => new Map(map).set(key, value);
const added = (history: readonly number[] | undefined, value: number): number[] => [...(history ?? []), value].slice(-HISTORY);
const isStale = (atMs: number, now: number) => now - atMs >= STALE_MS;
const share = (used: number, total: number) => (total > 0 ? (used / total) * 100 : 0);

/** Keeps what a frame said. `now` is this device's own time in milliseconds, not the frame's `ts`. A frame the UI has no use for changes nothing. */
export function receive(session: Session, frame: Frame, now: number): Session {
  switch (frame.type) {
    case "agent.link":
      return { ...session, links: withKey(session.links, frame.payload.rig, frame.payload) };
    case "media.state": {
      const { from, payload: state } = frame;
      const key = `${from} ${state.source}`;
      // Taken out first, so that the last one in the map is always the newest.
      const media = new Map(session.media);
      media.delete(key);
      return { ...session, heard: withKey(session.heard, from, now), media: media.set(key, { from, state, atMs: now }) };
    }
    case "audio.state": {
      const audio = new Map(session.audio);
      audio.delete(frame.from);
      return { ...session, heard: withKey(session.heard, frame.from, now), audio: audio.set(frame.from, frame.payload.volume) };
    }
    case "stats.snapshot": {
      const { payload: snapshot } = frame;
      const last = session.stats.get(snapshot.rig);
      // After a silence the sparklines begin again, or they would draw the gap as if it had not been there.
      const before = last && !isStale(last.atMs, now) ? last : undefined;
      return {
        ...session,
        heard: withKey(session.heard, frame.from, now),
        stats: withKey(session.stats, snapshot.rig, {
          atMs: now,
          snapshot,
          cpu: added(before?.cpu, snapshot.cpu.usage_pct),
          ram: added(before?.ram, share(snapshot.ram.used_mb, snapshot.ram.total_mb)),
          // By place: two GPUs of one model have the same name. Another name there is another GPU.
          gpus: snapshot.gpus.map((gpu, i) => added(before?.snapshot.gpus[i]?.name === gpu.name ? before.gpus[i] : [], gpu.usage_pct)),
        }),
      };
    }
    case "engine.status": {
      const { rig, engine } = frame.payload;
      const known = withKey(session.engines.get(rig), engine, { status: frame.payload, atMs: now });
      return { ...session, heard: withKey(session.heard, frame.from, now), engines: withKey(session.engines, rig, known) };
    }
    case "deck.layout":
      return { ...session, deck: frame.payload };
    case "action.result": {
      const { action_id } = frame.payload;
      const sentMs = session.runs.get(action_id)?.sentMs ?? now;
      return { ...session, runs: withKey(session.runs, action_id, { sentMs, answer: { ...frame.payload, atMs: now } }) };
    }
    case "pomodoro.state": {
      const { payload: state } = frame;
      const { timer } = session;
      const known = timer?.state.blocks_total === state.blocks_total ? timer.seen : undefined;
      const before = known?.get(state.block_index);
      const kind = state.phase === "idle" ? before?.kind : state.phase;
      // Before the session begins the first block is whole, and so is any block in the first frame after another one.
      const wholeMin = Math.ceil(state.remaining_s / 60);
      const begins = state.phase === "idle" || (known !== undefined && timer?.state.block_index !== state.block_index);
      const isWhole = begins && wholeMin > 0 && wholeMin * 60 - state.remaining_s <= FIRST_FRAME_SEC;
      const minutes = isWhole ? wholeMin : before?.minutes;
      const seen = withKey(known, state.block_index, { ...(kind && { kind }), ...(minutes !== undefined && { minutes }) });
      return { ...session, timer: { state, atMs: now, seen } };
    }
    case "time.now": {
      const { time_ms, utc_offset_min, rough } = frame.payload;
      const before = session.time;
      // The core never goes back from a real time to a rough one. If such a frame comes, it changes nothing.
      if (rough && before && !before.rough) return session;
      const utcOffsetMin = utc_offset_min ?? before?.utcOffsetMin;
      return { ...session, time: { timeMs: time_ms, rough: rough === true, atMs: now, ...(utcOffsetMin !== undefined && { utcOffsetMin }) } };
    }
    default:
      return session;
  }
}

/**
 * The time of day at `now`: what the last `time.now` said, plus what has passed since it arrived, in
 * the zone it named. Undefined when it is not known: no `time.now` yet, only a rough one, or no
 * offset ever heard, because a moment with no zone is no local time.
 */
export function clockShown(session: Session, now: number): ClockReading | undefined {
  const { time } = session;
  if (!time || time.rough || time.utcOffsetMin === undefined) return undefined;
  return movedOn({ epochMs: time.timeMs, utcOffsetMin: time.utcOffsetMin }, now - time.atMs);
}

/** Notes that a tile was run: call it with the `action.run` that `toProtocol()` gave. */
export function ran(session: Session, tile: Pick<LayoutTile, "action_id" | "label">, now: number): Session {
  const recent = [tile.label, ...session.recent.filter((label) => label !== tile.label)].slice(0, 4);
  return { ...session, recent, runs: withKey(session.runs, tile.action_id, { sentMs: now }) };
}

/** Opens a deck page. The protocol does not know which one is open; `toSampleData()` keeps it to pages there are. */
export const openPage = (session: Session, page: number): Session => ({ ...session, page });

/** The PC the screens are about: the first that is online, or else the first the core named. The UI has room for one. */
export function rigShown(session: Session): string | undefined {
  const links = [...session.links.values()];
  return (links.find((link) => link.state === "online") ?? links[0])?.rig;
}

/**
 * How the link to that PC stands. A core that has sent no `agent.link` has no result yet either. Its
 * `offline` only says that there is no link, so it is never "off": the UI does not know that.
 */
export function linkShown(session: Session, rig: string | undefined): { link: LinkState; linkReason?: LinkReason } {
  const link = rig === undefined ? undefined : session.links.get(rig);
  if (!link) return { link: "connecting" };
  switch (link.state) {
    case "online":
      return { link: "ok" };
    case "offline":
      return { link: "unreachable" };
    case "attention":
      return { link: "attention", linkReason: link.reason };
    default:
      return { link: link.state };
  }
}

/**
 * The player the screens show: the newest that plays, or else the newest. One on a PC that the core
 * says is not online does not count.
 */
export function mediaShown(session: Session): Media | undefined {
  const there = [...session.media.values()].reverse().filter(({ from }) => isThere(session, from));
  return there.find((one) => one.state.playing) ?? there[0];
}
/** Whether what `from` said still counts: a PC that the core says is not online does not. */
function isThere(session: Session, from: string): boolean {
  const link = session.links.get(from.replace(/^agent:/, ""));
  return from === "device" || link === undefined || link.state === "online";
}

/**
 * The volume the screens show and the dial sets: that of the PC whose player they show, or else of
 * the PC that said its volume last. It is a PC's own, so there is one with nothing playing too.
 */
export function volumeShown(session: Session): number | undefined {
  const there = [...session.audio].reverse().filter(([from]) => isThere(session, from));
  const playing = mediaShown(session)?.from;
  const level = (there.find(([from]) => from === playing) ?? there[0])?.[1];
  return typeof level === "number" && Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : undefined;
}

/** "desktop" as the screens write it: "Desktop". */
const rigName = (rig: string | undefined): string => (rig ? rig.charAt(0).toUpperCase() + rig.slice(1) : "");
const ENGINE_NAMES: Record<EngineKind, string> = { basalt: "Basalt", "llama.cpp": "llama.cpp", strata: "Strata" };
const gb = (mb: number) => mb / 1024;

function media(session: Session, now: number) {
  const level = volumeShown(session);
  const volume = level === undefined ? { volumeKnown: false as const } : { volume: level };
  const shown = mediaShown(session);
  if (!shown) return volume;
  const { from, state, atMs } = shown;
  // Any frame from the player's sender shows that it is still there. Once it has been silent for too
  // long nobody knows whether the track still plays, so it stands where it was then.
  const silentAt = (session.heard.get(from) ?? atMs) + STALE_MS;
  const gone = state.playing ? Math.max(0, Math.min(now, silentAt) - atMs) : 0;
  const position = state.position_ms + gone;
  return {
    title: state.title,
    artist: state.artist,
    app: state.app,
    device: from.startsWith("agent:") ? rigName(from.slice("agent:".length)) : "",
    positionSec: (state.duration_ms > 0 ? Math.min(position, state.duration_ms) : position) / 1000,
    durationSec: state.duration_ms / 1000,
    playing: state.playing && now < silentAt,
    ...volume,
    ...(isCoverPath(state.art_url) && { art: state.art_url }),
  };
}

/**
 * The timer. The protocol says which block it is, of how many, and the time left. The UI has work and
 * break by turns for as long as the person likes, so this is only as good as these guesses:
 * - The blocks take turns and the first is work, so the round is counted from the block's index.
 * - A length is known only when the UI saw a block of that kind begin. Otherwise it is 0, and the
 *   screens leave it out. The core's blocks may all differ, and then "Next: Break · 10 min" can be wrong.
 * - It runs when a frame came within `SILENT_MS`, so a pause shows up to 2.5 seconds late.
 * - After a block ends the core runs the next one already, as the UI does. `block_done` stays until the
 *   person does something, and the notice of the UI goes after `TURN_SEC` too.
 * - The core's session ends with its last block. The UI's does not, so it is then back at its setup.
 * - Nothing says how long was worked, so `focusedSec` is 0 and Stop shows no summary: whoever connects
 *   this must count in the UI, or have the protocol carry it.
 */
function timer(session: Session, now: number, clock: ClockReading | undefined) {
  if (!session.timer) return {};
  const { state, atMs, seen } = session.timer;
  const last = (kind: Phase) => [...seen.values()].filter((block) => block.kind === kind && block.minutes !== undefined).at(-1)?.minutes;
  // The first block is not called work until it runs.
  const [workMin, breakMin] = [last("work") ?? seen.get(0)?.minutes, last("break")];
  if (state.phase === "idle" || state.block_index >= state.blocks_total) return { state: "setup", workMin, breakMin };
  const phase: Phase = state.phase;
  const own = seen.get(state.block_index)?.minutes;
  const round = Math.floor(state.block_index / 2) + 1;
  const running = now - atMs <= SILENT_MS;
  // Only so good that Stop asks when it should: a phase that was not seen to begin, or one before this one, counts as long.
  const long = ASK_AFTER_SEC + 1;
  const ranSec = own === undefined || state.block_index > 0 ? long : Math.max(0, own * 60 - state.remaining_s);
  return {
    workMin: phase === "work" ? own : workMin,
    breakMin: phase === "break" ? own : breakMin,
    state: running ? "running" : "paused",
    phase,
    round,
    roundsDone: phase === "work" ? round - 1 : round,
    leftSec: state.remaining_s,
    ranSec,
    // From the time of day now, not from the device's clock: the frame is `now - atMs` old.
    endsAt: running ? endTime(clock, state.remaining_s - (now - atMs) / 1000) : "",
    ...(state.block_done && own !== undefined && own * 60 - state.remaining_s < TURN_SEC && { turned: { to: phase, round } }),
  };
}

/** The readings, or nothing but the names once they are too old. */
function stats(session: Session, rig: string | undefined, now: number) {
  const last = rig === undefined ? undefined : session.stats.get(rig);
  const known = last && !isStale(last.atMs, now) ? last : undefined;
  // An engine is listed while it or its PC is heard, and its rate counts only while it is heard itself.
  const engines = [...((rig === undefined ? undefined : session.engines.get(rig))?.values() ?? [])]
    .map(({ status, atMs }) => ({ status, fresh: !isStale(atMs, now) }))
    .filter(({ fresh }) => fresh || known);
  return {
    pc: rigName(rig),
    cpuLoad: known?.snapshot.cpu.usage_pct,
    cpuHistory: known?.cpu,
    ramUsedGb: known && gb(known.snapshot.ram.used_mb),
    ramTotalGb: known && gb(known.snapshot.ram.total_mb),
    ramHistory: known?.ram,
    gpus: last?.snapshot.gpus.map((gpu, i) => ({
      name: gpu.name,
      ...(known && {
        load: gpu.usage_pct,
        history: known.gpus[i],
        usedGb: gb(gpu.vram_used_mb),
        totalGb: gb(gpu.vram_total_mb),
        watts: gpu.power_w,
        tempC: gpu.temp_c,
      }),
    })),
    engines: engines.map(({ status, fresh }) => ({
      name: ENGINE_NAMES[status.engine],
      running: status.up,
      tokensPerSec: fresh ? status.tokens_per_s : undefined,
      model: status.model,
    })),
  };
}

/** What a run shows on its tile at this moment. */
function runOf(run: Run | undefined, now: number): Pick<DeckTile, "status" | "message" | "result"> {
  const shownMs = ANSWER_SHOWN_SEC * 1000;
  if (!run) return {};
  if (run.answer) {
    if (now - run.answer.atMs >= shownMs) return {};
    const { ok, message } = run.answer;
    return { ...(ok ? { status: "ok", result: DONE } : { status: "failed" }), ...(message && { message }) };
  }
  const waited = now - run.sentMs;
  if (waited < NO_ANSWER_MS) return { status: "running" };
  return waited < NO_ANSWER_MS + shownMs ? { status: "failed", message: "No answer" } : {};
}

/** The layout's pages as the screens have them, 8 tiles at most on each. `deck.page` and `openPage()` count these. */
export const deckPages = (session: Session): { name: string; tiles: LayoutTile[] }[] => splitPages(session.deck?.pages ?? []);

/**
 * The deck. Every tile asks for a full hold: the protocol neither says which ones need it nor what
 * an `action_id` does, so Shut down looks like any other tile, and none can be taken for harmless.
 * Once `deck.layout` carries the hold, take it from there, and still ask for it where it is missing.
 */
function deck(session: Session, now: number) {
  const pages = deckPages(session).map((page) => ({
    name: page.name,
    tiles: page.tiles.map(({ id, label, icon, action_id }) => ({ id, label, icon, hold: true, ...runOf(session.runs.get(action_id), now) })),
  }));
  // The greeting goes by the time of day, which the app puts in (`atTimeOfDay()` in data/clock.ts).
  return { greeting: "", pages, page: session.page, recent: session.recent };
}

/**
 * What the screens show at the time `now`, in milliseconds. Call it on every frame and about once a
 * second: the track moves on between frames, an answer on a tile goes away again, and old readings
 * stop counting. `now` only measures how old a frame is, and it is never shown. Use a clock that only
 * counts on and cannot be set (the page's monotonic clock), and the same one as for `receive()`: the core may set the
 * device's own clock, and that jump would look like time that passed.
 *
 * The time of day is the session's own (`clockShown()`). Nobody hands one in.
 */
export function toSampleData(session: Session, now: number): SampleData {
  const rig = rigShown(session);
  const clock = clockShown(session, now);
  const link = linkShown(session, rig);
  const statsMs = rig === undefined ? undefined : session.stats.get(rig)?.atMs;
  return normalise({
    pcOn: link.link === "ok",
    ...link,
    ...(statsMs !== undefined && isStale(statsMs, now) && { staleSec: (now - statsMs) / 1000 }),
    ...(clock && { clock }),
    media: media(session, now),
    pomodoro: timer(session, now, clock),
    stats: stats(session, rig, now),
    deck: deck(session, now),
  });
}
