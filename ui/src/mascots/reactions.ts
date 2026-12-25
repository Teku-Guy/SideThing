import type { SampleData } from "../data/types";
import { anyGpuTooWarm, writing } from "./mood";

/**
 * Reactions: what the buddy does, once, about something that just happened. Each one moves the
 * whole picture as one piece, with the keyframes `cn-react-<name>` in reactions.css, whose
 * durations must match these (reactions.test.ts checks).
 */
export const REACTIONS = {
  /** The next track: a little bounce. */
  bounce: 900,
  /** A Deck tile that worked: a nod, twice. */
  nod: 1000,
  /** A Deck tile that failed: starts back, and shivers. */
  flinch: 900,
  /** The timer starting, or a break that is over: stands up straight. */
  stand: 1500,
  /** A GPU getting hot: fans itself, looking worried. */
  fan: 1800,
  /** A model starting to write: leans in to read along. */
  "lean-in": 1800,
} as const;
export type Reaction = keyof typeof REACTIONS;

/** A reaction to play. Another `count` is another time, also of the same one. */
export interface Cue {
  reaction: Reaction;
  count: number;
}

type Seen = Pick<SampleData, "media" | "pomodoro" | "stats" | "pcOn"> & { deck: Pick<SampleData["deck"], "pages"> };

/** The tiles that ended a run between the two, one way or the other. */
const ended = (before: Seen, after: Seen, how: "ok" | "failed") => {
  const statuses = new Map(before.deck.pages.flatMap((page) => page.tiles.map((tile) => [tile.id, tile.status] as const)));
  // A tile that was not there before has not just been run.
  return after.deck.pages.some((page) => page.tiles.some((tile) => tile.status === how && statuses.has(tile.id) && statuses.get(tile.id) !== how));
};

/**
 * What the buddy does about a change in the data, if anything. `before` is the data a moment ago
 * and `after` the data now. One at a time: what the person's own hand set off comes first when it
 * went wrong, then a GPU getting hot, then the rest.
 */
export function reactionFor(before: Seen, after: Seen): Reaction | null {
  // As the PC comes or goes everything changes at once, and none of it just happened. The timer is the device's own.
  if (before.pcOn && after.pcOn) {
    if (ended(before, after, "failed")) return "flinch";
    if (anyGpuTooWarm(after.stats) && !anyGpuTooWarm(before.stats)) return "fan";
    if (ended(before, after, "ok")) return "nod";
  }
  const works = ({ pomodoro }: Seen) => pomodoro.state === "running" && pomodoro.phase === "work";
  const starts = after.pomodoro.state === "running" && before.pomodoro.state !== "running";
  if (starts || (works(after) && !works(before))) return "stand";
  if (before.pcOn && after.pcOn) {
    const were = writing(before.stats);
    if (writing(after.stats).some((name) => !were.includes(name))) return "lean-in";
    const track = ({ media }: Seen) => `${media.title}\n${media.artist}`;
    if (after.media.playing && after.media.title.trim() && track(after) !== track(before)) return "bounce";
  }
  return null;
}
