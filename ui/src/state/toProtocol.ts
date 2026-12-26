import { inSession } from "../data/pomodoro";
import type { SampleData } from "../data/types";
import type { Actions } from "./actions";
import { deckPages, mediaShown, type Session } from "./fromProtocol";
import type { FrameOf, MediaCommand, MessageType, Payloads, PomodoroCommand } from "./protocol";
import { ASK_AFTER_SEC } from "./timer";

/** What the UI sends to the core because of something a person did. */
type Sent = "media.command" | "pomodoro.command" | "action.run";
export type Outgoing = { [T in Sent]: { type: T; payload: Payloads[T] } }[Sent];

/** What becomes of a call: these messages are sent in this order, the UI does it alone, or nothing can be done and why. */
export type Mapped = { send: Outgoing[] } | { local: true } | { cannot: string };

/** Every action of a screen, and the run at the end of a full hold, which App asks for itself. */
export interface Calls extends Actions {
  runHeldTile(id: string): void;
}

/** What is known when the call is made: the session, and the data the person was looking at. */
export interface Shown {
  session: Session;
  data: SampleData;
}

/** A seek stops this far before the end of the track. */
export const SEEK_END_GAP_SEC = 1;

const LOCAL: Mapped = { local: true };
const cannot = (why: string): Mapped => ({ cannot: why });

const toPlayer = ({ session }: Shown, command: MediaCommand["command"], value?: number): Mapped => {
  const source = mediaShown(session)?.state.source;
  if (!source) return cannot("nothing is playing");
  return { send: [{ type: "media.command", payload: { source, command, ...(value !== undefined && { value }) } }] };
};

const toTimer = ({ session }: Shown, ...commands: PomodoroCommand["command"][]): Mapped =>
  session.timer ? { send: commands.map((command) => ({ type: "pomodoro.command", payload: { command } })) } : cannot("the core has not sent its timer");

/** A tile runs from a tap only when it needs no hold, and from a full hold only when it needs one. */
function toTile({ session, data }: Shown, id: string, held: boolean): Mapped {
  const drawn = data.deck.tiles.find((tile) => tile.id === id);
  const tile = deckPages(session)[data.deck.page]?.tiles.find((one) => one.id === id);
  if (!drawn || !tile) return cannot("no such tile on the open page");
  if (Boolean(drawn.hold) !== held) return cannot(held ? "the tile needs no hold" : "the tile needs a full hold");
  return { send: [{ type: "action.run", payload: { action_id: tile.action_id } }] };
}

/** The core's `reset` ends the session and goes back to the first block, which is what Stop does. */
const toStop = (shown: Shown): Mapped => toTimer(shown, "reset");

function toSkip(shown: Shown): Mapped {
  const { state } = shown.data.pomodoro;
  if (!inSession({ state })) return cannot("there is no phase to skip");
  return state === "paused" ? toTimer(shown, "skip", "start") : toTimer(shown, "skip");
}

function toAsk(shown: Shown): Mapped {
  const { pomodoro } = shown.data;
  if (!inSession(pomodoro)) return cannot("there is no session to stop");
  return pomodoro.ranSec > ASK_AFTER_SEC ? LOCAL : toStop(shown);
}

/**
 * Each call and the protocol message it becomes. The type makes a forgotten action an error.
 *
 * | Call | Message |
 * | --- | --- |
 * | `togglePlay`, `nextTrack`, `previousTrack` | `media.command` `play_pause`, `next`, `prev` |
 * | `seekBy` | `media.command` `seek` to the place shown plus the step, in milliseconds, so the steps of one turn add up whatever the player has told so far. `skip_seconds` for a track with no length. None when the player says it cannot seek |
 * | `volumeBy` | `media.command` `volume` with the new level, 0 to 1: the level shown plus the step. It needs no player. None while no PC has said its volume |
 * | `togglePomodoro`, `startSession` | `pomodoro.command` `start` or `pause`. GAP: the core runs its own list of blocks and stops after the last |
 * | `skipPhase` | `pomodoro.command` `skip`, and `start` after it from a pause, because the core stays paused then. GAP: no message puts a skip back, so Back cannot undo it |
 * | `confirmStop` | `pomodoro.command` `reset` |
 * | `askStop` | The UI asks alone. A session of under a minute is stopped at once: `reset` |
 * | `dismissTurn` | `pomodoro.command` `start`: it takes `block_done` away and changes nothing else in a timer that runs |
 * | `cancelStop`, `dismissSummary`, `openLength` | The UI does these alone: the core knows no question, no summary and no highlight |
 * | `adjustLength` | None. GAP: no message sets a length, the core reads its blocks from its config |
 * | `usePreset` | The UI does this alone: no message sets a length, so the presets and the two lengths they give are the UI's own. GAP: the core's session does not follow them |
 * | `runTile`, `runHeldTile` | `action.run` |
 * | `holdStart`, `holdEnd`, `scrubStart`, `showDeckPage` | The UI does these alone |
 */
export const TO_PROTOCOL: { [K in keyof Calls]: (shown: Shown, ...args: Parameters<Calls[K]>) => Mapped } = {
  togglePlay: (shown) => toPlayer(shown, "play_pause"),
  nextTrack: (shown) => toPlayer(shown, "next"),
  previousTrack: (shown) => toPlayer(shown, "prev"),
  seekBy: (shown, seconds) => {
    if (!Number.isFinite(seconds) || seconds === 0) return cannot("no distance to seek");
    if (mediaShown(shown.session)?.state.can_seek === false) return cannot("the player cannot seek");
    const { positionSec, durationSec } = shown.data.media;
    if (!(durationSec > 0)) return toPlayer(shown, "skip_seconds", seconds);
    // Never onto the very end: that would be the next track, which nobody asked for.
    const top = Math.max(0, durationSec - SEEK_END_GAP_SEC);
    return toPlayer(shown, "seek", Math.round(Math.min(top, Math.max(0, positionSec + seconds)) * 1000));
  },
  volumeBy: (shown, share) => {
    const { volume, volumeKnown } = shown.data.media;
    if (volumeKnown === false) return cannot("the PC has not said its volume");
    // Whole percents, as the PC reports it.
    const level = Math.round(Math.min(1, Math.max(0, volume + (Number.isFinite(share) ? share : 0))) * 100) / 100;
    // The volume is the PC's, so it is set with nothing playing too. The core finds the PC.
    const source = mediaShown(shown.session)?.state.source ?? "pc";
    return { send: [{ type: "media.command", payload: { source, command: "volume", value: level } }] };
  },
  togglePomodoro: (shown) => toTimer(shown, shown.data.pomodoro.state === "running" ? "pause" : "start"),
  startSession: (shown) => (inSession(shown.data.pomodoro) ? cannot("a session runs already") : toTimer(shown, "start")),
  skipPhase: (shown) => toSkip(shown),
  askStop: (shown) => toAsk(shown),
  confirmStop: (shown) => (inSession(shown.data.pomodoro) ? toStop(shown) : cannot("there is no session to stop")),
  cancelStop: () => LOCAL,
  dismissTurn: (shown) => (shown.data.pomodoro.turned ? toTimer(shown, "start") : cannot("no phase has just begun")),
  dismissSummary: () => LOCAL,
  openLength: () => LOCAL,
  adjustLength: () => cannot("the protocol cannot set a length"),
  usePreset: () => LOCAL,
  runTile: (shown, id) => toTile(shown, id, false),
  runHeldTile: (shown, id) => toTile(shown, id, true),
  holdStart: () => LOCAL,
  holdEnd: () => LOCAL,
  scrubStart: () => LOCAL,
  showDeckPage: () => LOCAL,
};

/** The whole frame for a message. The caller makes the `id`, unique for each frame, and gives the time in Unix milliseconds. */
export const toFrame = <T extends MessageType>(type: T, payload: Payloads[T], id: string, ts: number): FrameOf<T> => ({
  v: 0, type, id, ts: Math.round(ts), from: "ui", payload,
});
