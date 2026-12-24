import type { SampleData } from "../data/types";

/**
 * The stand-in for the backend: made-up data that reacts to the controls, so the front end can
 * be used before the device core is connected. Every change is a pure function from the old
 * data to the new, which is what makes it testable and what the real connection will replace.
 */
export type Event =
  | { type: "tick"; seconds: number }
  | { type: "togglePlay" }
  | { type: "seekBy"; seconds: number }
  | { type: "nextTrack" }
  | { type: "previousTrack" }
  | { type: "volumeBy"; share: number }
  | { type: "togglePomodoro" }
  | { type: "skipBlock" }
  | { type: "resetBlock" }
  | { type: "runTile"; id: string }
  /** A full hold on a held-only tile ended: now it runs. */
  | { type: "runHeldTile"; id: string }
  | { type: "showDeckPage"; index: number };

/** The made-up album the stand-in plays through. The first one is the prototype's. */
export const TRACKS = [
  { title: "Night Drive", artist: "Lumen Fields", durationSec: 252 },
  { title: "Paper Lanterns", artist: "Odd Harbor", durationSec: 198 },
  { title: "Low Tide Radio", artist: "Mira Sol", durationSec: 224 },
] as const;

export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const finite = (value: number) => (Number.isFinite(value) ? value : 0);

function withTrack(data: SampleData, step: number): SampleData {
  const at = TRACKS.findIndex((track) => track.title === data.media.title);
  const next = TRACKS[(Math.max(0, at) + step + TRACKS.length) % TRACKS.length]!;
  return { ...data, media: { ...data.media, ...next, positionSec: 0 } };
}

function withBlock(data: SampleData, index: number): SampleData {
  const { blocks } = data.pomodoro;
  if (blocks.length === 0) return data;
  const current = ((index % blocks.length) + blocks.length) % blocks.length;
  // The stand-in has no clock of its own, so it cannot say when a new block ends.
  const { finished: _finished, ...pomodoro } = data.pomodoro;
  return { ...data, pomodoro: { ...pomodoro, current, leftSec: finite(blocks[current]!.minutes) * 60, endsAt: "" } };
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
          position >= data.media.durationSec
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
      return data.media.positionSec > 3
        ? { ...data, media: { ...data.media, positionSec: 0 } }
        : withTrack(data, -1);
    case "volumeBy":
      // Rounded to a whole percent, so many small steps never leave 0.7000000000000001.
      return {
        ...data,
        media: { ...data.media, volume: clamp(Math.round((data.media.volume + finite(event.share)) * 100) / 100, 0, 1) },
      };
    case "togglePomodoro":
      return unfinished({ ...data, pomodoro: { ...data.pomodoro, running: !data.pomodoro.running } });
    case "skipBlock": {
      // Skipping the block on offer after one ended goes straight into the one after it.
      const skipped = withBlock(data, data.pomodoro.current + 1);
      return data.pomodoro.finished === undefined ? skipped : { ...skipped, pomodoro: { ...skipped.pomodoro, running: true } };
    }
    case "resetBlock":
      return withBlock(data, data.pomodoro.current);
    case "runTile":
    case "runHeldTile": {
      const ran = data.deck.tiles.find((tile) => tile.id === event.id);
      // A tile that needs a full hold (Sleep, Shut down) never runs from a plain press, and a
      // confirmed hold only runs a tile that asks for one.
      if (!ran || Boolean(ran.hold) !== (event.type === "runHeldTile")) return data;
      return {
        ...data,
        deck: {
          ...data.deck,
          // One result at a time: the tile that just ran says so, the others go quiet.
          tiles: data.deck.tiles.map((tile) => ({ ...tile, result: tile.id === event.id ? "Done" : undefined })),
          recent: [ran.label, ...data.deck.recent.filter((label) => label !== ran.label)].slice(0, 4),
        },
      };
    }
    case "showDeckPage":
      return Number.isInteger(event.index) && event.index >= 0 && event.index < data.deck.pages.length
        ? { ...data, deck: { ...data.deck, page: event.index } }
        : data;
  }
}
