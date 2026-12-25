import type { SampleData } from "../data/types";
import type { Actions } from "./actions";
import { deckPages, mediaShown, type Session } from "./fromProtocol";
import type { FrameOf, MediaCommand, MessageType, Payloads, PomodoroCommand } from "./protocol";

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

/** `reset` always goes to the first block, so it only fits when that is the block to go to. */
const toFirstBlock = (shown: Shown, isFirst: boolean): Mapped =>
  isFirst ? toTimer(shown, "reset") : cannot("the protocol can only reset the whole session, not the current block");

/**
 * Each call and the protocol message it becomes. The type makes a forgotten action an error.
 *
 * | Call | Message |
 * | --- | --- |
 * | `togglePlay`, `nextTrack`, `previousTrack` | `media.command` `play_pause`, `next`, `prev` |
 * | `seekBy` | `media.command` `skip_seconds`, unless the player says it cannot seek |
 * | `volumeBy` | None: PROTOCOL.md does not say what `value` means for `volume` |
 * | `togglePomodoro` | `pomodoro.command` `start` or `pause` |
 * | `skipBlock` | `pomodoro.command` `skip`, with `pause` after it, because the UI's next block waits to be started |
 * | `resetBlock`, `stopTimer` | `pomodoro.command` `reset` when that leads to the same block (the first), otherwise none |
 * | `dismissBlockDone` | `pomodoro.command` `pause`: it puts the notice away, and stops the next block, which the core has begun |
 * | `adjustBlockMinutes` | None: no message sets a block's length |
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
    return toPlayer(shown, "skip_seconds", seconds);
  },
  volumeBy: () => cannot("the protocol does not say what a volume's value means"),
  // After a block ended the core is running the next one already: `start` puts the notice away and leaves it running.
  togglePomodoro: (shown) => toTimer(shown, shown.data.pomodoro.running ? "pause" : "start"),
  skipBlock: (shown) => {
    // Skipping the block on offer goes straight into the one after it, as the core does by itself.
    if (shown.data.pomodoro.finished !== undefined) return toTimer(shown, "skip");
    // The core does not skip in a session that has not begun, so it is begun first.
    return shown.session.timer?.state.phase === "idle" ? toTimer(shown, "start", "skip", "pause") : toTimer(shown, "skip", "pause");
  },
  resetBlock: (shown) => toFirstBlock(shown, shown.data.pomodoro.current === 0),
  // The next block has then lost the seconds the notice was up: the core cannot stop it any sooner.
  dismissBlockDone: (shown) => (shown.data.pomodoro.finished === undefined ? cannot("no block has just ended") : toTimer(shown, "pause")),
  // Stopping after a block ended goes to the first one, whichever it was.
  stopTimer: (shown) => toFirstBlock(shown, shown.data.pomodoro.current === 0 || shown.data.pomodoro.finished !== undefined),
  adjustBlockMinutes: () => cannot("the protocol cannot set a block's length"),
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
