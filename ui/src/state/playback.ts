import type { SampleData, Stats } from "../data/types";
import { drift } from "./drift";
import { dueSteps, isScene, SCENES, STORY } from "./scenes";
import { clamp, finite, reduce, type Event } from "./standin";

/**
 * The stand-in's data together with what plays on it: the story, and stats that move. Without
 * either (the default) it is `reduce` and nothing more.
 */
export interface Playback {
  data: SampleData;
  /** Seconds into the story, counting on past the end of a loop. Null when no story plays. */
  storySec: number | null;
  /** How many times faster than real time the story runs. 1 without a story. */
  speed: number;
  /** The stats the moving ones wander around, or null when the stats stand still. */
  level: Stats | null;
  /** Steps the stats have taken. It seeds the next one, so a run is the same every time. */
  drifted: number;
}

/**
 * The starting data with one of the address's switches applied after another:
 * - `?scene=music` starts in a named situation (`SCENES`), and `?scene=story` plays the story,
 *   `&speed=4` four times faster.
 * - `?live=1` makes the stats move. In the story they always do.
 * - `?left=5` starts with that many seconds left on the running block, so the end of a block can
 *   be watched without waiting 37 minutes.
 * - `?pc=off` (or `?moment=off`, for compare.mjs) starts with the PC off.
 * - `?empty=now` starts with nothing playing, `?empty=deck` with no tiles, `?empty=all` with both.
 */
export function startPlayback(sample: SampleData, query: URLSearchParams): Playback {
  const scene = query.get("scene");
  const story = scene === "story";
  let data = story ? STORY[0]!.apply(sample) : isScene(scene) ? SCENES[scene](sample) : sample;

  const left = Number(query.get("left") ?? "");
  if (Number.isFinite(left) && left > 0) data = { ...data, pomodoro: { ...data.pomodoro, leftSec: left } };
  if (query.get("pc") === "off" || query.get("moment") === "off") data = { ...data, pcOn: false };
  const empty = query.get("empty");
  if (empty === "now" || empty === "all") {
    data = { ...data, media: { ...data.media, title: "", artist: "", playing: false, positionSec: 0, durationSec: 0 } };
  }
  if (empty === "deck" || empty === "all") data = { ...data, deck: { ...data.deck, tiles: [] } };

  const speed = Number(query.get("speed") ?? "");
  return {
    data,
    storySec: story ? 0 : null,
    speed: story && Number.isFinite(speed) && speed > 0 ? clamp(speed, 0.25, 20) : 1,
    level: story || query.get("live") === "1" ? data.stats : null,
    drifted: 0,
  };
}

/** What happens next. A tick's `seconds` are real ones: the story's speed is applied here. */
export function play(state: Playback, event: Event): Playback {
  if (event.type !== "tick") {
    const data = reduce(state.data, event);
    return data === state.data ? state : { ...state, data };
  }
  const seconds = Math.max(0, finite(event.seconds)) * state.speed;
  let { data, storySec, level, drifted } = state;
  data = reduce(data, { type: "tick", seconds });
  if (level) {
    data = { ...data, stats: drift(data.stats, level, drifted) };
    drifted += 1;
  }
  if (storySec !== null) {
    const until = storySec + seconds;
    for (const step of dueSteps(storySec, until)) {
      data = step.apply(data);
      // The level takes the same step from where it was, not from where the stats wandered to.
      if (level) level = step.apply({ ...data, stats: level }).stats;
    }
    storySec = until;
  }
  return { ...state, data, storySec, level, drifted };
}
