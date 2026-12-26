import { inSession, PRESETS, type PresetId } from "../data/pomodoro";
import type { Phase, SampleData } from "../data/types";
import { clockShown, deckPages, NO_ANSWER_MS, NOTHING_YET, openPage, ran, toSampleData, type Session } from "./fromProtocol";
import { normalise } from "./normalise";
import type { AgentLink, AgentPair, Frame, Hello } from "./protocol";
import { adjustLength, setLengths, type Lengths } from "./timer";
import { TO_PROTOCOL, toFrame, type Calls, type Outgoing } from "./toProtocol";

/**
 * The page on a link to the device core: what is kept, what is shown, and what a call becomes. All
 * of it pure, with the time handed in; `useCore.ts` owns the socket and the timers.
 *
 * The protocol has no place for three things the screens need, so the page keeps them itself:
 * - the Stop question (the core knows no question),
 * - the two lengths before a session (no message sets a length, see `toProtocol.ts`). They are shown
 *   and remembered, but the core's session runs its own blocks whatever they say,
 * - the open deck page and the recent tiles, which `Session` has already.
 * The volume is the PC's, as `audio.state` says it. A turn of the dial asks for a new level and
 * shows it at once, for `VOLUME_HOLD_MS`, so the next step of the same turn counts on from it and
 * not from what the PC said before the first. A place in the track that the page asked for is shown
 * the same way, for `SEEK_HOLD_MS`, and counted on while the track plays.
 */

/** How long a level the page asked for is shown before what the PC says counts again. */
export const VOLUME_HOLD_MS = 1500;

/** How long a place in the track the page asked for is shown before what the player says counts again. */
export const SEEK_HOLD_MS = 2000;

/** What the hello says the page's version is. The core only asks that it is not empty. */
export const UI_VERSION = "0.1.0";

/** The first wait before a new try, doubled after each one that fails, up to the longest. A link that opened begins again at the first. */
export const RETRY_FIRST_MS = 1000;
export const RETRY_LONGEST_MS = 10_000;
export const retryAfter = (failed: number): number => Math.min(RETRY_LONGEST_MS, RETRY_FIRST_MS * 2 ** Math.max(0, failed));

/** What the page keeps that the core does not know. */
export interface Local {
  confirmStop: boolean;
  /** The lengths the person set here, or null while they set none. */
  lengths: Lengths | null;
  /** The volume the page last asked for and when, or null while it asked for none. */
  volume: { level: number; atMs: number } | null;
  /** The place in the track the page last asked for, when, and in which track, or null while it asked for none. */
  seek: { positionMs: number; atMs: number; title: string; durationSec: number } | null;
}
export const NOTHING_LOCAL: Local = { confirmStop: false, lengths: null, volume: null, seek: null };

export interface Linked {
  session: Session;
  local: Local;
}
export const UNLINKED: Linked = { session: NOTHING_YET, local: NOTHING_LOCAL };

/**
 * The link closed. Everything the core said is forgotten, the prompts too, as PROTOCOL.md asks: it
 * says it all again after the next hello. The time of day is kept and counted on, because the core
 * being away does not make it wrong, and so is what the page owns itself.
 */
export function closed({ session, local }: Linked): Linked {
  return { session: { ...NOTHING_YET, time: session.time, page: session.page, recent: session.recent }, local: { ...local, confirmStop: false, volume: null, seek: null } };
}

/** `ws://<host>/ws` for what `?core=` names: `1` is the host the page came from, anything else a `host:port`. Null when it names nothing usable. */
export function coreAddress(value: string | null, pageHost: string): string | null {
  if (value === null || value === "" || value === "0") return null;
  const host = value === "1" ? pageHost : value;
  return /^[A-Za-z0-9.-]+(:\d{1,5})?$|^\[[0-9A-Fa-f:]+\](:\d{1,5})?$/.test(host) ? `ws://${host}/ws` : null;
}

/** The page's first frame. */
export const helloPayload = (): Hello => ({ role: "ui", version: UI_VERSION });

/** What the screens show at `now`: the core's data with the page's own parts over it. */
export function shownData({ session, local }: Linked, now: number): SampleData {
  const data = toSampleData(session, now);
  let { pomodoro } = data;
  if (pomodoro.state === "setup" && local.lengths) pomodoro = setLengths(pomodoro, local.lengths);
  if (local.confirmStop && inSession(pomodoro)) pomodoro = { ...pomodoro, confirmStop: true };
  // A level asked for a moment ago is the one to show, and to step on from, while the PC knows its volume at all.
  const asked = local.volume && now - local.volume.atMs < VOLUME_HOLD_MS && data.media.volumeKnown !== false ? { volume: local.volume.level } : {};
  return normalise({ ...data, pomodoro, media: { ...data.media, ...asked, ...soughtPlace(local, data, now) } });
}

/** The place asked for a moment ago, counted on while the track plays, as long as it is still that track. */
function soughtPlace({ seek }: Local, { media }: SampleData, now: number): { positionSec?: number } {
  if (!seek || now - seek.atMs >= SEEK_HOLD_MS || media.title !== seek.title || media.durationSec !== seek.durationSec) return {};
  const on = seek.positionMs + (media.playing ? Math.max(0, now - seek.atMs) : 0);
  return { positionSec: Math.min(on / 1000, media.durationSec) };
}

/** True while a tile waits for its answer, so the page looks again sooner. */
export const isWaiting = ({ runs }: Session, now: number): boolean => [...runs.values()].some((run) => !run.answer && now - run.sentMs < NO_ANSWER_MS);

/** The prompt that is up, if an agent offers to pair: the first one the core named. */
export type PairPrompt = { rig: string; offer: string; replaces: boolean };
export function pairPrompt({ links }: Session): PairPrompt | null {
  const asking = [...links.values()].find((link): link is AgentLink & { state: "pairing" } => link.state === "pairing");
  return asking ? { rig: asking.rig, offer: asking.offer, replaces: asking.replaces === true } : null;
}

/** The answer to a prompt. Null when that prompt is no longer the one that is up: a late press accepts nothing. */
export function pairAnswer(session: Session, prompt: PairPrompt, accepted: boolean): AgentPair | null {
  const up = pairPrompt(session);
  return up && up.rig === prompt.rig && up.offer === prompt.offer ? { rig: prompt.rig, offer: prompt.offer, accepted } : null;
}

/** A call from a screen, by its name. */
export type Call = { [K in keyof Calls]: { name: K; args: Parameters<Calls[K]> } }[keyof Calls];

const lengthsOf = ({ workMin, breakMin }: Pick<Lengths, "workMin" | "breakMin">): Lengths => ({ workMin, breakMin });

/** What the page does about a call by itself. */
function alone(linked: Linked, call: Call, data: SampleData): Linked {
  const { session, local } = linked;
  const { pomodoro } = data;
  switch (call.name) {
    case "askStop":
      return inSession(pomodoro) ? { session, local: { ...local, confirmStop: true } } : linked;
    case "cancelStop":
    case "confirmStop":
      return local.confirmStop ? { session, local: { ...local, confirmStop: false } } : linked;
    case "adjustLength": {
      const [which, deltaMin] = call.args as [Phase, number];
      const next = adjustLength(pomodoro, which, deltaMin);
      // A countdown and a stopwatch are the stand-in's: the core's timer has blocks, and no way to be told of another kind.
      return next === pomodoro || next.kind ? linked : { session, local: { ...local, lengths: lengthsOf(next) } };
    }
    case "usePreset": {
      const preset = PRESETS.find(({ id }) => id === (call.args[0] as PresetId));
      return preset && pomodoro.state === "setup" ? { session, local: { ...local, lengths: lengthsOf(preset) } } : linked;
    }
    case "showDeckPage":
      return { session: openPage(session, call.args[0] as number), local };
    default:
      return linked;
  }
}

/**
 * A call from a screen: what is kept after it, and the messages to send, in order. `data` is what the
 * person was looking at. A call the protocol has no message for sends nothing; `why` then says so.
 */
export function called(linked: Linked, call: Call, data: SampleData, now: number): { linked: Linked; send: Outgoing[]; why?: string } {
  const map = TO_PROTOCOL[call.name] as (shown: { session: Session; data: SampleData }, ...args: unknown[]) => ReturnType<(typeof TO_PROTOCOL)["togglePlay"]>;
  const mapped = map({ session: linked.session, data }, ...call.args);
  // The Stop question is answered by the page whether or not something is sent with it, and the lengths are the page's own.
  let next = alone(linked, call, data);
  if (!("send" in mapped)) return { linked: next, send: [], ...("cannot" in mapped && { why: mapped.cannot }) };
  for (const message of mapped.send) {
    if (message.type === "media.command" && message.payload.command === "volume" && message.payload.value !== undefined)
      next = { ...next, local: { ...next.local, volume: { level: message.payload.value, atMs: now } } };
    if (message.type === "media.command" && message.payload.command === "seek" && message.payload.value !== undefined)
      next = { ...next, local: { ...next.local, seek: { positionMs: message.payload.value, atMs: now, title: data.media.title, durationSec: data.media.durationSec } } };
    if (message.type !== "action.run") continue;
    const { action_id } = message.payload;
    const tile = deckPages(next.session).flatMap((page) => page.tiles).find((one) => one.action_id === action_id);
    if (tile) next = { ...next, session: ran(next.session, tile, now) };
  }
  return { linked: next, send: mapped.send };
}

/** The `ts` of a frame the page sends: the time of day as the core said it, or the page's own clock while nobody did. */
export const stampOf = (session: Session, now: number, ownClockMs: number): number => clockShown(session, now)?.epochMs ?? ownClockMs;

/** One frame for the socket, as text. */
export const frameText = <T extends Frame["type"]>(type: T, payload: Extract<Frame, { type: T }>["payload"], id: string, ts: number): string =>
  JSON.stringify(toFrame(type, payload as never, id, ts));
