import { clampLength, inSession } from "../data/pomodoro";
import type { ClockReading, Phase, PomodoroTimer, SampleData, Stats } from "../data/types";
import { drift } from "./drift";
import { dueSteps, isScene, SCENES, STORY } from "./scenes";
import { stressed } from "./stress";
import { clamp, finite, reduce, withEnd, type Event } from "./standin";
import { FROZEN_READING } from "./standinClock";
import { setupTimer, type Lengths } from "./timer";

/** The PC "answers" this long after a tile was run. */
export const ANSWER_SEC = 0.6;
/** An answer stays on its tile this long, so an old one never looks fresh. */
export const ANSWER_SHOWN_SEC = 5;
const FAIL_MESSAGE = "The PC did not answer";

/**
 * The stand-in's data together with what plays on it: the story, and stats that move. Without
 * either (the default) it is `reduce` and nothing more.
 */
export interface Playback {
  data: SampleData;
  /** Seconds into the story, counting on past the end of a loop. Null when no story plays. */
  storySec: number | null;
  /** How many times faster than real time the story or the stress scene runs. 1 without them. */
  speed: number;
  /** The stats the moving ones wander around, or null when the stats stand still. */
  level: Stats | null;
  /** Steps the stats have taken. It seeds the next one, so a run is the same every time. */
  drifted: number;
  /** True in the stress scene, where every reading changes on every tick. */
  stress: boolean;
  /** The tiles that were run and still show it, by id: how many seconds since the run, or since its answer. */
  runs: Readonly<Record<string, number>>;
  /** The ids of the tiles that fail, for looking at a failure: `?fail=record`. */
  fails: readonly string[];
}

/** True while a tile waits for its answer. */
export const isWaiting = ({ data, runs }: Playback): boolean =>
  Object.keys(runs).some((id) => data.deck.pages.some((page) => page.tiles.some((tile) => tile.id === id && tile.status === "running")));

/** Moves every run on: an answer when it is due, and quiet again some time after it. */
function answered(state: Playback, seconds: number): Playback {
  let { data } = state;
  const runs: Record<string, number> = {};
  const tiles = data.deck.pages.flatMap((page) => page.tiles).concat(data.deck.tiles);
  for (const [id, before] of Object.entries(state.runs)) {
    const since = before + seconds;
    if (tiles.find((tile) => tile.id === id)?.status !== "running") {
      if (since >= ANSWER_SHOWN_SEC) data = reduce(data, { type: "tileQuiet", id });
      else runs[id] = since;
    } else if (since < ANSWER_SEC) runs[id] = since;
    else {
      const ok = !state.fails.includes(id);
      data = reduce(data, { type: "tileAnswer", id, ok, message: ok ? undefined : FAIL_MESSAGE });
      runs[id] = 0;
    }
  }
  return { ...state, data, runs };
}

const POSES = ["setup", "work", "break", "paused", "summary"] as const;

/**
 * The timer in the state the address asks for, or null when it asks for none. It is what the state would be
 * after `round` rounds with these lengths, a quarter into the phase, as the sample is.
 */
function posed(timer: PomodoroTimer, query: URLSearchParams): PomodoroTimer | null {
  const count = (name: string) => {
    const value = Number(query.get(name) ?? "");
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined;
  };
  const [work, pause, rounds] = [count("work"), count("break"), count("round")];
  const asked = POSES.find((name) => name === query.get("pomo"));
  // The notice of a changeover, by itself, is that of a break that begins.
  const turned = query.get("moment") === "done";
  const pose = asked ?? (turned ? "break" : work || pause || rounds ? "work" : undefined);
  if (!pose) return null;
  const asKind = query.get("kind");
  const kind = asKind === "countdown" || asKind === "stopwatch" ? asKind : undefined;
  const setup = setupTimer({
    workMin: work ? clampLength("work", work) : timer.workMin,
    breakMin: pause ? clampLength("break", pause) : timer.breakMin,
    kind,
  });
  if (pose === "setup") return setup;
  // A countdown and a stopwatch a quarter of the way through the work length, or what they came to.
  if (kind) {
    const quarter = Math.round(setup.workMin * 60 * 0.246);
    const sec = kind === "stopwatch" ? quarter : setup.workMin * 60;
    if (pose === "summary") return { ...setup, state: "summary", summary: { rounds: 0, focusedSec: 0, shownSec: 0, ended: { what: kind === "stopwatch" ? "stopwatch" : "timeUp", sec } } };
    return { ...setup, state: pose === "paused" ? "paused" : "running", leftSec: kind === "stopwatch" ? quarter : setup.workMin * 60 - quarter, ranSec: quarter };
  }
  const round = Math.min(rounds ?? (pose === "summary" ? 3 : 1), 99);
  const [workSec, breakSec] = [setup.workMin * 60, setup.breakMin * 60];
  if (pose === "summary") return { ...setup, state: "summary", summary: { rounds: round, focusedSec: round * workSec, shownSec: 0 } };
  const phase: Phase = pose === "break" || (pose === "paused" && query.get("phase") === "break") ? "break" : "work";
  const spent = turned ? 1 : Math.round((phase === "work" ? workSec : breakSec) * 0.246);
  const roundsDone = phase === "work" ? round - 1 : round;
  return {
    ...setup, state: pose === "paused" ? "paused" : "running", phase, round, roundsDone,
    leftSec: (phase === "work" ? workSec : breakSec) - spent,
    focusedSec: roundsDone * workSec + (phase === "work" ? spent : 0),
    ranSec: roundsDone * workSec + (round - 1) * breakSec + spent,
  };
}

/**
 * The starting data with one of the address's switches applied after another:
 * - `?scene=music` starts in a named situation (`SCENES`), and `?scene=story` plays the story,
 *   `&speed=4` four times faster.
 * - `?scene=stress` changes every reading on every tick, for watching the memory on the device over
 *   hours. It takes `&speed=` too. Pausing the music or the timer still works, and stops that part.
 * - `?live=1` makes the stats move. In the story they always do.
 * - `?left=5` starts with that many seconds left on the phase that runs, so a changeover can be
 *   watched without waiting 37 minutes.
 * - `?pomo=setup`, `work`, `break`, `paused` or `summary` puts the timer in that state, `&round=3` in that
 *   round, and `&work=90&break=15` gives it those lengths. `?moment=done` begins with a break that has just begun.
 *   A pause is one of work, unless `&phase=break` makes it one of the break. `&kind=countdown` or
 *   `&kind=stopwatch` poses that timer in place of the Pomodoro.
 * - `?pc=off` (or `?moment=off`, for compare.mjs) starts with the PC off.
 * - `?fail=record` makes the tile with that id fail when it is run.
 * - `?empty=now` starts with nothing playing, `?empty=deck` with no tiles, `?empty=all` with both.
 *
 * Asked for nothing about the timer, a page that is not frozen begins without a session, at the
 * person's own `lengths`. A frozen page has the sample's, which runs, as the comparisons need it.
 *
 * `clock` is the time of day, to say when the phase ends. A frozen page gives none, and keeps the end
 * time in the sample; a posed timer's is then worked out from the frozen page's time (`FROZEN_READING`).
 * `lengths` are the person's own, which a frozen page does not give either. `session` is the session
 * that was running when the page was last open (`kept.ts`): it takes the place of the setup.
 */
/** True when the address asks for nothing about the timer or the story: then the timer is the person's own, and is kept. */
export function isPlain(query: URLSearchParams): boolean {
  const scene = query.get("scene");
  if (scene === "story" || scene === "stress" || isScene(scene)) return false;
  return !["left", "moment", "pomo", "work", "break", "round", "kind"].some((name) => query.has(name));
}

export function startPlayback(sample: SampleData, query: URLSearchParams, clock?: ClockReading, lengths?: Lengths, session?: PomodoroTimer): Playback {
  const scene = query.get("scene");
  const story = scene === "story";
  const stress = scene === "stress";
  let data = story ? STORY[0]!.apply(sample) : isScene(scene) ? SCENES[scene](sample) : sample;

  const poses = posed(data.pomodoro, query);
  if (poses) data = { ...data, pomodoro: poses };
  else if (lengths && isPlain(query)) data = { ...data, pomodoro: session ?? setupTimer(lengths) };

  const left = Number(query.get("left") ?? "");
  if (Number.isFinite(left) && left > 0 && inSession(data.pomodoro)) data = { ...data, pomodoro: { ...data.pomodoro, leftSec: left } };
  if (poses) data = withEnd(data, FROZEN_READING);
  if (query.get("pc") === "off" || query.get("moment") === "off") data = { ...data, pcOn: false };
  const empty = query.get("empty");
  if (empty === "now" || empty === "all") {
    data = { ...data, media: { ...data.media, title: "", artist: "", playing: false, positionSec: 0, durationSec: 0 } };
  }
  if (empty === "deck" || empty === "all") {
    data = { ...data, deck: { ...data.deck, tiles: [], pages: data.deck.pages.map((page) => ({ ...page, tiles: [] })) } };
  }
  if (clock !== undefined) data = withEnd(data, clock);

  const fail = query.get("fail");
  const speed = Number(query.get("speed") ?? "");
  return {
    data,
    storySec: story ? 0 : null,
    speed: (story || stress) && Number.isFinite(speed) && speed > 0 ? clamp(speed, 0.25, 20) : 1,
    level: story || stress || query.get("live") === "1" ? data.stats : null,
    drifted: 0,
    stress,
    // A result that is there from the start goes away like any other.
    runs: Object.fromEntries(data.deck.tiles.filter((tile) => tile.status).map((tile) => [tile.id, 0])),
    fails: fail ? [fail] : [],
  };
}

/** What happens next. A tick's `seconds` are real ones: the story's speed is applied here. */
export function play(state: Playback, event: Event): Playback {
  if (event.type !== "tick") {
    const data = reduce(state.data, event);
    if (data === state.data) return state;
    const ran = event.type === "runTile" || event.type === "runHeldTile";
    return { ...state, data, runs: ran ? { ...state.runs, [event.id]: 0 } : state.runs };
  }
  const seconds = Math.max(0, finite(event.seconds)) * state.speed;
  // The PC answers in real time, however fast the story runs.
  const after = answered(state, Math.max(0, finite(event.seconds)));
  let { data, storySec, level, drifted } = after;
  data = reduce(data, { type: "tick", seconds, now: event.now, clock: event.clock });
  if (level) {
    data = { ...data, stats: drift(data.stats, level, drifted) };
    drifted += 1;
  }
  if (storySec !== null) {
    const until = storySec + seconds;
    const due = dueSteps(storySec, until);
    for (const step of due) {
      data = step.apply(data);
      // The level takes the same step from where it was, not from where the stats wandered to.
      if (level) level = step.apply({ ...data, stats: level }).stats;
    }
    if (due.length > 0) data = withEnd(data, event.clock);
    storySec = until;
  }
  if (state.stress) data = stressed(state.data, data, drifted, Object.keys(after.runs));
  return { ...after, data, storySec, level, drifted };
}
