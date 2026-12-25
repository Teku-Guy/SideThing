import { endTime } from "../data/clock";
import { inSession, PRESETS, type PresetId } from "../data/pomodoro";
import type { ClockReading, DeckTile, Phase, PomodoroTimer, SampleData } from "../data/types";
import { DONE } from "../data/words";
import { adjustLength, ASK_AFTER_SEC, askStop, cancelStop, dismissSummary, dismissTurn, passTime, setLengths, skipPhase, startTimer, stopTimer, toggleTimer } from "./timer";

/**
 * The stand-in for the backend: made-up data that reacts to the controls, so the front end can
 * be used before the device core is connected. Every change is a pure function from the old
 * data to the new, which is what makes it testable and what the real connection will replace.
 */
export type Event =
  | { type: "tick"; seconds: number; now?: number; clock?: ClockReading }
  | { type: "togglePlay" }
  | { type: "seekBy"; seconds: number }
  | { type: "nextTrack" }
  | { type: "previousTrack" }
  | { type: "volumeBy"; share: number }
  /**
   * `clock` is the time of day at this moment, to say when the phase ends. Without it nobody knows.
   * `now` is the system's milliseconds and only measures: how long ago a skip was. The timer's rules are in timer.ts.
   */
  | { type: "startSession"; now?: number; clock?: ClockReading }
  | { type: "togglePomodoro"; now?: number; clock?: ClockReading }
  | { type: "skipPhase"; now?: number; clock?: ClockReading }
  | { type: "askStop" }
  | { type: "confirmStop" }
  | { type: "cancelStop" }
  | { type: "dismissTurn" }
  | { type: "dismissSummary" }
  | { type: "adjustLength"; which: Phase; deltaMin: number }
  | { type: "usePreset"; id: PresetId }
  /** Puts the timer back to what it was before a skip (`undoAfter` keeps it). */
  | { type: "restoreTimer"; pomodoro: PomodoroTimer; now?: number; clock?: ClockReading }
  /** The time of day is another than was thought: the clock was set, changed its zone, or is not known any more. */
  | { type: "clockSet"; clock?: ClockReading }
  | { type: "runTile"; id: string }
  /** A full hold on a held-only tile ended: now it runs. */
  | { type: "runHeldTile"; id: string }
  /** The PC answered: the tile's action worked, or it did not. */
  | { type: "tileAnswer"; id: string; ok: boolean; message?: string }
  /** The answer has been up long enough. */
  | { type: "tileQuiet"; id: string }
  | { type: "showDeckPage"; index: number };

/** The made-up album the stand-in plays through. The first one is the prototype's. */
export const TRACKS = [
  { title: "Night Drive", artist: "Lumen Fields", durationSec: 252 },
  { title: "Paper Lanterns", artist: "Odd Harbor", durationSec: 198 },
  { title: "Low Tide Radio", artist: "Mira Sol", durationSec: 224 },
] as const;

export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const finite = (value: number | undefined): number => (value !== undefined && Number.isFinite(value) ? value : 0);

/** True for something with no end, such as a radio stream. */
const endless = (data: SampleData) => !(data.media.durationSec > 0);

/**
 * Says when the phase that is running ends, or nothing while the timer stands still or the time of day is
 * not known. `clock` is the time of day now. `endTime` writes it as every other clock in the UI is written: "3:10 PM".
 */
export function withEnd(data: SampleData, clock: ClockReading | undefined): SampleData {
  const { pomodoro } = data;
  // A stopwatch has no end.
  const endsAt = pomodoro.state === "running" && pomodoro.kind !== "stopwatch" ? endTime(clock, finite(pomodoro.leftSec)) : "";
  return endsAt === pomodoro.endsAt ? data : { ...data, pomodoro: { ...pomodoro, endsAt } };
}

/** Changes one tile wherever it is, on the open page and in the list of pages. */
function withTile(data: SampleData, id: string, change: (tile: DeckTile) => DeckTile): SampleData {
  const { deck } = data;
  const changed = (tiles: DeckTile[]) => tiles.map((tile) => (tile.id === id ? change(tile) : tile));
  return { ...data, deck: { ...deck, tiles: changed(deck.tiles), pages: deck.pages.map((page) => ({ ...page, tiles: changed(page.tiles) })) } };
}

/** The tile with nothing to say about an earlier run. */
function quiet(tile: DeckTile): DeckTile {
  const { status: _status, message: _message, result: _result, ...rest } = tile;
  return rest;
}

function withTrack(data: SampleData, step: number): SampleData {
  const at = TRACKS.findIndex((track) => track.title === data.media.title);
  const next = TRACKS[(Math.max(0, at) + step + TRACKS.length) % TRACKS.length]!;
  return { ...data, media: { ...data.media, ...next, positionSec: 0 } };
}

/** The data with another timer in it, or the same data when it is the same timer. */
const withTimer = (data: SampleData, pomodoro: PomodoroTimer): SampleData => (pomodoro === data.pomodoro ? data : { ...data, pomodoro });

/** The same for a change that starts the timer or stops it: says anew when the phase ends. */
const timed = (data: SampleData, pomodoro: PomodoroTimer, now: ClockReading | undefined): SampleData => (pomodoro === data.pomodoro ? data : withEnd({ ...data, pomodoro }, now));

export function reduce(data: SampleData, event: Event): SampleData {
  switch (event.type) {
    case "tick": {
      const seconds = Math.max(0, finite(event.seconds));
      let next = data;
      if (data.media.playing) {
        const position = data.media.positionSec + seconds;
        next =
          !endless(data) && position >= data.media.durationSec
            ? withTrack(next, 1)
            : { ...next, media: { ...next.media, positionSec: position } };
      }
      const pomodoro = passTime(data.pomodoro, seconds);
      next = withTimer(next, pomodoro);
      // The phase that has begun ends at another time.
      if (pomodoro.endsAt !== data.pomodoro.endsAt) next = withEnd(next, event.clock);
      return next;
    }
    case "togglePlay":
      return { ...data, media: { ...data.media, playing: !data.media.playing } };
    case "seekBy":
      // A live stream has no other place to go to.
      if (endless(data)) return data;
      return {
        ...data,
        media: {
          ...data.media,
          positionSec: clamp(data.media.positionSec + finite(event.seconds), 0, data.media.durationSec),
        },
      };
    case "nextTrack":
      return withTrack(data, 1);
    case "previousTrack":
      // As players do: back goes to the start of this track first, and to the one before it
      // only when this one has barely begun.
      return data.media.positionSec > 3 && !endless(data)
        ? { ...data, media: { ...data.media, positionSec: 0 } }
        : withTrack(data, -1);
    case "volumeBy":
      // Rounded to a whole percent, so many small steps never leave 0.7000000000000001.
      return {
        ...data,
        media: { ...data.media, volume: clamp(Math.round((data.media.volume + finite(event.share)) * 100) / 100, 0, 1) },
      };
    case "startSession":
      return timed(data, startTimer(data.pomodoro), event.clock);
    case "togglePomodoro":
      return timed(data, toggleTimer(data.pomodoro), event.clock);
    case "skipPhase":
      return timed(data, skipPhase(data.pomodoro), event.clock);
    case "restoreTimer":
      return timed(data, event.pomodoro, event.clock);
    case "clockSet":
      // The phase ends when it did, but at another time of day.
      return withEnd(data, event.clock);
    case "askStop":
      return withTimer(data, askStop(data.pomodoro));
    case "confirmStop":
      return withTimer(data, stopTimer(data.pomodoro));
    case "cancelStop":
      return withTimer(data, cancelStop(data.pomodoro));
    case "dismissTurn":
      return withTimer(data, dismissTurn(data.pomodoro));
    case "dismissSummary":
      return withTimer(data, dismissSummary(data.pomodoro));
    case "adjustLength":
      return withTimer(data, adjustLength(data.pomodoro, event.which, event.deltaMin));
    case "usePreset": {
      const preset = PRESETS.find(({ id }) => id === event.id);
      return preset ? withTimer(data, setLengths(data.pomodoro, preset)) : data;
    }
    case "runTile":
    case "runHeldTile": {
      const ran = data.deck.tiles.find((tile) => tile.id === event.id);
      // A tile that needs a full hold (Sleep, Shut down) never runs from a plain press, and a
      // confirmed hold only runs a tile that asks for one.
      if (!ran || Boolean(ran.hold) !== (event.type === "runHeldTile")) return data;
      const begun = withTile(data, event.id, (tile) => ({ ...quiet(tile), status: "running" }));
      const recent = [ran.label, ...data.deck.recent.filter((label) => label !== ran.label)].slice(0, 4);
      return { ...begun, deck: { ...begun.deck, recent } };
    }
    case "tileAnswer":
      return withTile(data, event.id, (tile) => ({
        ...quiet(tile),
        ...(event.ok ? { status: "ok", result: DONE } : { status: "failed" }),
        ...(event.message && { message: event.message }),
      }));
    case "tileQuiet":
      return withTile(data, event.id, quiet);
    case "showDeckPage": {
      if (!Number.isFinite(event.index) || data.deck.pages.length === 0) return data;
      const page = clamp(Math.round(event.index), 0, data.deck.pages.length - 1);
      return page === data.deck.page ? data : { ...data, deck: { ...data.deck, page, tiles: data.deck.pages[page]!.tiles } };
    }
  }
}

/** For this long after a skip, Back puts the timer back. */
export const UNDO_MS = 5000;

/** The timer as it was before the last skip. */
export interface Undo {
  what: "skip";
  pomodoro: PomodoroTimer;
  /** When it was skipped, in milliseconds. */
  at: number;
}

/** What Back can undo once this event has changed the data. One step is kept, for `UNDO_MS`, and no longer than the session. */
export function undoAfter(undo: Undo | null, event: Event, before: SampleData): Undo | null {
  switch (event.type) {
    case "skipPhase":
      return event.now === undefined || !inSession(before.pomodoro) ? undo : { what: "skip", pomodoro: dismissTurn(before.pomodoro), at: event.now };
    case "restoreTimer":
    case "confirmStop":
      return null;
    case "askStop":
      // A session of under a minute ends there and then; a question can still be answered with "Keep going".
      return before.pomodoro.ranSec > ASK_AFTER_SEC ? undo : null;
    case "tick":
      return undo && event.now !== undefined && event.now - undo.at >= UNDO_MS ? null : undo;
    default:
      return undo;
  }
}
