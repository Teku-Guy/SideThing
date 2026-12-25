import { clampMinutes, currentIndex, hasTimer, isReady } from "../data/pomodoro";
import type { DeckTile, Pomodoro, SampleData } from "../data/types";
import { DONE } from "../data/words";
import { clockTime } from "../data/clock";

/**
 * The stand-in for the backend: made-up data that reacts to the controls, so the front end can
 * be used before the device core is connected. Every change is a pure function from the old
 * data to the new, which is what makes it testable and what the real connection will replace.
 */
export type Event =
  | { type: "tick"; seconds: number; now?: number }
  | { type: "togglePlay" }
  | { type: "seekBy"; seconds: number }
  | { type: "nextTrack" }
  | { type: "previousTrack" }
  | { type: "volumeBy"; share: number }
  /** `now` is the time in milliseconds, to say when the block ends. Without it nobody knows. */
  | { type: "togglePomodoro"; now?: number }
  | { type: "skipBlock"; now?: number }
  | { type: "resetBlock"; now?: number }
  /** Puts away the notice that a block ended. The next block stays ready, and nothing starts. */
  | { type: "dismissBlockDone" }
  /** Puts the timer back to what it was before a skip or a reset (`undoAfter` keeps it). */
  | { type: "restoreTimer"; pomodoro: Pomodoro; now?: number }
  | { type: "adjustBlockMinutes"; deltaMin: number }
  | { type: "stopTimer" }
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
 * Says when the block that is running ends, or nothing while the timer stands still or the time is not known.
 * `clockTime` writes it, as it writes every other clock in the UI, so they all read alike: "3:10 PM".
 */
export function withEnd(data: SampleData, now: number | undefined): SampleData {
  const { pomodoro } = data;
  const endsAt = pomodoro.running && now !== undefined ? clockTime(new Date(now + finite(pomodoro.leftSec) * 1000)) : "";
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

function withBlock(data: SampleData, index: number): SampleData {
  const { blocks } = data.pomodoro;
  if (blocks.length === 0) return data;
  const current = ((index % blocks.length) + blocks.length) % blocks.length;
  const { finished: _finished, ...pomodoro } = data.pomodoro;
  return { ...data, pomodoro: { ...pomodoro, current, leftSec: finite(blocks[current]!.minutes) * 60, endsAt: "" } };
}

/** Lines a block up at its full length, not started. */
function readyBlock(data: SampleData, index: number): SampleData {
  const next = withBlock(data, index);
  return next === data ? data : { ...next, pomodoro: { ...next.pomodoro, running: false } };
}

/** A block ran out: the next one is lined up but not started, until the person says so. */
export function blockEnded(data: SampleData): SampleData {
  const ended = data.pomodoro.current;
  const next = withBlock(data, ended + 1);
  return { ...next, pomodoro: { ...next.pomodoro, running: false, finished: ended } };
}

export function unfinished(data: SampleData): SampleData {
  if (data.pomodoro.finished === undefined) return data;
  const { finished: _finished, ...pomodoro } = data.pomodoro;
  return { ...data, pomodoro };
}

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
      if (data.pomodoro.running) {
        const left = data.pomodoro.leftSec - seconds;
        next =
          left <= 0
            ? blockEnded(next)
            : { ...next, pomodoro: { ...next.pomodoro, leftSec: left } };
      }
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
    case "togglePomodoro":
      return withEnd(unfinished({ ...data, pomodoro: { ...data.pomodoro, running: !data.pomodoro.running } }), event.now);
    case "skipBlock": {
      // Skipping the block on offer after one ended goes straight into the one after it.
      // Any other skip leaves the next block ready, so its length can be set first.
      if (!hasTimer(data.pomodoro)) return data;
      // After the last one there is nothing to make ready: the session is over, as when it runs out.
      if (currentIndex(data.pomodoro) === data.pomodoro.blocks.length - 1) return blockEnded(data);
      const skipped = readyBlock(data, data.pomodoro.current + 1);
      if (data.pomodoro.finished === undefined) return skipped;
      return withEnd({ ...skipped, pomodoro: { ...skipped.pomodoro, running: true } }, event.now);
    }
    case "resetBlock":
      return readyBlock(data, data.pomodoro.current);
    case "dismissBlockDone":
      return unfinished(data);
    case "restoreTimer":
      return withEnd({ ...data, pomodoro: event.pomodoro }, event.now);
    case "stopTimer":
      return readyBlock(data, data.pomodoro.finished === undefined ? data.pomodoro.current : 0);
    case "adjustBlockMinutes": {
      const { pomodoro } = data;
      if (!isReady(pomodoro)) return data;
      const current = currentIndex(pomodoro);
      const before = pomodoro.blocks[current]!.minutes;
      const minutes = clampMinutes(before + finite(event.deltaMin));
      if (minutes === before) return data;
      const blocks = pomodoro.blocks.map((block, index) => (index === current ? { ...block, minutes } : block));
      return { ...data, pomodoro: { ...pomodoro, blocks, current, leftSec: minutes * 60, endsAt: "" } };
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

/** For this long after a skip or a reset, Back puts the timer back. */
export const UNDO_MS = 5000;

/** The timer as it was before the last skip or reset. */
export interface Undo {
  what: "skip" | "reset";
  pomodoro: Pomodoro;
  /** When it was skipped or reset, in milliseconds. */
  at: number;
}

/** What Back can undo once this event has changed the data. One step is kept, and only for `UNDO_MS`. */
export function undoAfter(undo: Undo | null, event: Event, before: SampleData): Undo | null {
  switch (event.type) {
    case "skipBlock":
    case "resetBlock":
      // Nothing was lost, so an undo that is still open stays.
      if (event.now === undefined || !hasTimer(before.pomodoro) || (event.type === "resetBlock" && isReady(before.pomodoro))) return undo;
      return { what: event.type === "skipBlock" ? "skip" : "reset", pomodoro: before.pomodoro, at: event.now };
    case "restoreTimer":
      return null;
    case "tick":
      return undo && event.now !== undefined && event.now - undo.at >= UNDO_MS ? null : undo;
    default:
      return undo;
  }
}
