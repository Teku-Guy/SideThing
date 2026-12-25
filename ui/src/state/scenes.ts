import { splitPages } from "../data/deck";
import { SAMPLE, wander } from "../data/sample";
import type { DeckTile, Gpu, Media, Pomodoro, SampleData } from "../data/types";
import { blockEnded, reduce, unfinished } from "./standin";

/**
 * Named situations for the stand-in, so every mood of the buddy can be seen without waiting for
 * one: `?scene=music`. Each is made of small changes to the data, and the story is the same
 * changes played one after another.
 */
type Change = (data: SampleData) => SampleData;

const inOrder =
  (...changes: Change[]): Change =>
  (data) =>
    changes.reduce((now, change) => change(now), data);

const playing =
  (on: boolean): Change =>
  (data) => ({ ...data, media: { ...data.media, playing: on } });

const pcIs =
  (on: boolean): Change =>
  (data) => ({ ...data, pcOn: on });

/** Pausing or starting the timer also puts away a block that had just ended. */
const timing =
  (on: boolean): Change =>
  (data) => {
    const put = unfinished(data);
    return { ...put, pomodoro: { ...put.pomodoro, running: on } };
  };

/** GPU 0 is the one that does the work, so it is the only one a scene changes. */
const gpu0 =
  (reading: Pick<Gpu, "load" | "watts" | "tempC">): Change =>
  (data) => ({ ...data, stats: { ...data.stats, gpus: data.stats.gpus.map((gpu, i) => (i === 0 ? { ...gpu, ...reading } : gpu)) } });

const coolGpu = gpu0({ load: 5, watts: 42, tempC: 46 });
const busyGpu = gpu0({ load: 87, watts: 312, tempC: 71 });
const hotGpu = gpu0({ load: 99, watts: 348, tempC: 84 });

/** The model stays loaded and ready, but writes nothing. */
const enginesRest: Change = (data) => ({
  ...data,
  stats: { ...data.stats, engines: data.stats.engines.map((engine) => (engine.running ? { ...engine, tokensPerSec: 0 } : engine)) },
});

const engineWrites: Change = (data) => ({ ...data, stats: { ...data.stats, engines: SAMPLE.stats.engines } });

/** Draws GPU 0's sparkline again around its new load, as if the scene had been so for a while. */
const settled: Change = (data) => ({
  ...data,
  stats: { ...data.stats, gpus: data.stats.gpus.map((gpu, i) => (i === 0 && gpu.load !== undefined ? { ...gpu, history: wander(gpu.load, 1.3) } : gpu)) },
});

const nothingOn = inOrder(playing(false), enginesRest, timing(false), coolGpu);

const track =
  (changes: Partial<Media>): Change =>
  (data) => ({ ...data, media: { ...data.media, playing: true, ...changes } });

/** Ninety characters each, to see where a look cuts or wraps them. */
const LONG_TITLE = "The Unabridged Night Drive Along the Coast Road, With Every Stop on the Way Home, Part Two";
const LONG_ARTIST = "The Lumen Fields Chamber Orchestra and Choir, With Mira Sol, Odd Harbor and Other Visitors";

const manyGpus: Change = (data) => {
  const gpu = (name: string, load: number, tempC: number, usedGb: number, watts: number): Gpu => ({
    name, load, tempC, usedGb, watts, totalGb: 24, history: wander(load, 1.3),
  });
  const gpus = [gpu("GPU 0", 99, 84, 23.6, 348), gpu("GPU 1", 97, 88, 22.9, 341), gpu("GPU 2", 41, 58, 11.2, 164), gpu("GPU 3", 3, 39, 0.8, 21)];
  return { ...data, stats: { ...data.stats, gpus } };
};

const manyEngines: Change = (data) => ({
  ...data,
  stats: {
    ...data.stats,
    engines: [
      ...SAMPLE.stats.engines,
      { name: "Ollama", running: true, tokensPerSec: 118.4, model: "chat-small-q8" },
      { name: "vLLM", running: true, tokensPerSec: 0, model: "a-model-with-a-rather-long-name-q5" },
      { name: "ComfyUI", running: false },
    ],
  },
});

const MANY_BLOCKS: Pomodoro["blocks"] = [50, 10, 50, 10, 50, 30, 50, 10].map((minutes, i) => ({ kind: i % 2 === 0 ? "work" : "break", minutes }));

/** The sixth of eight blocks, a break, with twelve minutes left. */
const manyBlocks: Change = (data) => ({ ...data, pomodoro: { ...data.pomodoro, blocks: MANY_BLOCKS, current: 5, leftSec: 12 * 60, running: true } });

const TILE_ICONS = SAMPLE.deck.tiles.map((tile) => tile.icon);

/** Twenty tiles on the open page, its own first and then made-up ones. That is three pages, as `normalise()` would split them. */
const manyTiles: Change = (data) => {
  const { deck } = data;
  const extra = Array.from({ length: Math.max(0, 20 - deck.tiles.length) }, (_, i): DeckTile => {
    const number = deck.tiles.length + i + 1;
    return { id: `extra-${number}`, label: `Action number ${number}`, icon: TILE_ICONS[i % TILE_ICONS.length] ?? "pc" };
  });
  const pages = splitPages(deck.pages.map((page, i) => (i === deck.page ? { ...page, tiles: [...deck.tiles, ...extra] } : page)));
  return { ...data, deck: { ...deck, pages, tiles: pages[deck.page]?.tiles ?? [] } };
};

export const SCENES = {
  quiet: inOrder(nothingOn, settled),
  focus: inOrder(nothingOn, timing(true), settled),
  music: inOrder(playing(true), enginesRest, coolGpu, settled),
  /** The sample is already this. */
  writing: (data) => data,
  hot: inOrder(hotGpu, settled),
  done: blockEnded,
  /** A radio stream, which has no length. */
  live: track({ title: "Harbor Radio", artist: "Live from the pier", positionSec: 754, durationSec: 0 }),
  /** Text and a length that do not fit: 3 h 12 min, a good way in. */
  long: track({ title: LONG_TITLE, artist: LONG_ARTIST, positionSec: 4321, durationSec: (3 * 60 + 12) * 60 }),
  /** More of everything than a screen has room for. */
  many: inOrder(manyGpus, manyEngines, manyBlocks, manyTiles),
} satisfies Record<string, Change>;

export type SceneName = keyof typeof SCENES;

export const isScene = (name: string | null): name is SceneName => name !== null && Object.hasOwn(SCENES, name);

export interface StoryStep {
  name: string;
  /** Seconds after the start of the loop. */
  afterSec: number;
  apply: Change;
}

const nextTrack: Change = (data) => reduce(data, { type: "nextTrack" });

/**
 * A day in the life, for `?scene=story`. The first step puts back everything the others change,
 * so the loop can begin again from any point. The steps are at least six seconds apart, so a
 * line the buddy says has been read before the next one.
 */
export const STORY: readonly StoryStep[] = [
  { name: "quiet", afterSec: 0, apply: inOrder((data) => ({ ...data, pomodoro: SAMPLE.pomodoro }), nothingOn) },
  { name: "the timer starts", afterSec: 6, apply: timing(true) },
  { name: "music starts", afterSec: 12, apply: inOrder(nextTrack, playing(true)) },
  { name: "next track", afterSec: 20, apply: nextTrack },
  { name: "a model writes", afterSec: 27, apply: inOrder(engineWrites, busyGpu) },
  { name: "the model finishes", afterSec: 37, apply: inOrder(enginesRest, coolGpu) },
  { name: "a GPU gets hot", afterSec: 43, apply: hotGpu },
  { name: "it cools", afterSec: 51, apply: coolGpu },
  {
    name: "five minutes left",
    afterSec: 57,
    apply: inOrder(timing(true), (data) => ({ ...data, pomodoro: { ...data.pomodoro, leftSec: 5 * 60 } })),
  },
  { name: "the block ends", afterSec: 63, apply: blockEnded },
  { name: "the PC sleeps", afterSec: 70, apply: inOrder(nothingOn, pcIs(false)) },
  { name: "the PC wakes", afterSec: 76, apply: pcIs(true) },
];

/** The story begins again after this long. */
export const STORY_SEC = 84;

/**
 * The steps whose time came after `fromSec` and up to `toSec`, in order. Both count from the
 * start of the story and carry on past the end of a loop. After a long gap (a tab that slept)
 * only the last two loops count, since each loop starts by putting everything back.
 */
export function dueSteps(fromSec: number, toSec: number): StoryStep[] {
  const last = Math.floor(toSec / STORY_SEC);
  const first = Math.max(Math.floor(fromSec / STORY_SEC), last - 1);
  const due: StoryStep[] = [];
  for (let loop = first; loop <= last; loop++) {
    for (const step of STORY) {
      const at = loop * STORY_SEC + step.afterSec;
      if (at > fromSec && at <= toSec) due.push(step);
    }
  }
  return due;
}
