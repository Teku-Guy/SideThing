import type { MascotState } from "./engine";

/*
 * The flipbook: a mascot's movement drawn once as a strip of frames, then shown one frame at a
 * time, for the Car Thing, which cannot afford to redraw a moving SVG. This file holds the
 * clips (how each part moves in each state) and turns them into the strip's SVG text. It never
 * touches the page: `useFlipbook.ts` reads the drawing and shows the strip.
 */

/** More frames than this and the strip costs too much memory. */
export const MAX_FRAMES = 24;

/** Where a part is, against where it rests. Lengths are in the drawing's own units (240 across). */
export interface Move {
  x?: number;
  y?: number;
  /** Turned, in degrees. */
  r?: number;
  sx?: number;
  sy?: number;
  /** Opacity. Left out of a whole track, the part keeps the opacity it was drawn with. */
  o?: number;
}

/** How one part moves: where it is at certain frames, and even or eased steps in between. */
export interface Track {
  /** A CSS selector inside the mascot. A mascot without that part is simply not affected. */
  part: string;
  /** What it turns and stretches about, as a share of the part, where the drawing does not say. */
  origin?: string;
  /** Repeats after this many frames, which must go into the clip's frames. The whole clip if left out. */
  every?: number;
  /** Starts this many frames late, going round. */
  late?: number;
  ease?: "even" | "soft";
  /** In a clip with a `loop`: keyed over all the frames, not only over the loop. */
  all?: boolean;
  /** Over in a frame or two, as a blink is: a clip with fewer frames shows a key of it, not a blend. */
  quick?: boolean;
  keys: readonly (readonly [frame: number, move: Move])[];
}

export interface Clip {
  frames: number;
  fps: number;
  tracks: readonly Track[];
  /**
   * Where a clip is not simply played round and round (see `playlist`): this many frames are the
   * loop, and the rest are poses to cut to. `stands` says, for each of those, which frame of the
   * loop it is a version of, so a tail or a leaf does not jump when the eyes close.
   */
  loop?: number;
  stands?: readonly number[];
  /** For a clip shown in fewer frames than its tracks are keyed over (`clipOf`): how many those are. */
  keyed?: number;
}

const TOP_RIGHT = "100% 0";
const TOP_LEFT = "0 0";
const FEET = "50% 100%";
const MIDDLE = "50% 50%";

/** The confetti: where each piece flies to, in the order the engine draws them. */
const BITS = [[-70, -80], [70, -90], [-96, -30], [98, -40], [-40, -92], [36, -94], [-110, -70], [108, -76]] as const;

/** The idle clip: twelve frames of breathing, and twelve poses to cut to from them. */
const LOOP = 12;
export const IDLE = {
  /** The half shut and the shut eye, for the top and for the bottom of a breath. */
  blink: { 0: [12, 13], 6: [14, 15] },
  /** On the way there, looking (two frames to move between), and a blink while looking. */
  left: { turn: 16, hold: [17, 18], shut: 19 },
  right: { turn: 20, hold: [21, 22], shut: 23 },
} as const;
const STANDS = [0, 0, 6, 6, 0, 1, 2, 1, 0, 1, 2, 1];

/** Parts only some mascots have, moving gently, over one breath. */
const CALM_EXTRAS: readonly Track[] = [
  { part: ".tail", keys: [[0, {}], [3, { r: 10 }], [9, { r: -7 }]] },
  { part: ".sprig", keys: [[0, {}], [3, { r: -8 }], [9, { r: 3 }]] },
  { part: ".leaf", keys: [[0, {}], [3, { r: -8 }], [9, { r: 3 }]] },
  { part: ".lfL", keys: [[0, {}], [3, { r: 6 }], [8, { r: -12 }]] },
  { part: ".lfR", keys: [[0, {}], [3, { r: -6 }], [8, { r: 12 }]] },
  { part: ".flick", every: 4, keys: [[0, {}], [2, { sx: 0.95, sy: 1.07 }]] },
  { part: ".wv:nth-of-type(odd)", every: 6, keys: [[0, {}], [3, { sy: 0.5 }]] },
  { part: ".wv:nth-of-type(even)", every: 6, keys: [[0, {}], [2, { sy: 1.25 }], [4, { sy: 0.6 }]] },
  { part: ".spark", keys: [[0, {}], [6, { sx: 0.3, sy: 0.3, o: 0.2 }], [11, { o: 1 }]] },
  { part: ".bulb", ease: "even", keys: [[0, { o: 1 }], [6, { o: 1 }], [7, { o: 0.25 }], [9, { o: 0.25 }], [10, { o: 1 }]] },
  { part: ".sheen", keys: [[0, {}], [3, { r: 32 }], [9, { r: -32 }]] },
  { part: ".inner", keys: [[0, {}], [3, { r: 24 }], [9, { r: -24 }]] },
  { part: ".corona", keys: [[0, {}], [6, { sx: 1.12, sy: 1.12 }]] },
  // Eight rays alike: an eighth of a turn looks like none, so it goes round without a jump.
  { part: ".rays", ease: "even", keys: [[0, {}], [11, { r: 41.25 }]] },
  { part: ".needle", keys: [[0, {}], [3, { r: -14 }], [9, { r: 10 }]] },
  // The arm rides the groove. It turns about its base, the top right end of it.
  { part: ".tone", origin: TOP_RIGHT, keys: [[0, {}], [3, { r: 3 }], [9, { r: -3 }]] },
];

/**
 * Sparks that rise off a fire, fade, and start again from below, each at its own moment. They
 * are told apart by how many came before, because they sit among other shapes of the drawing.
 */
const rising = (every: number): Track[] =>
  [0.35, 0.65, 0.15].map((top, i): Track => {
    const gone = Math.max(1, Math.round(top * every));
    return {
      part: Array.from({ length: i + 1 }, () => ".ember-s").join(" ~ "),
      every,
      ease: "even",
      keys: [[0, { o: 1 }], [gone, { y: -44 * top - 8, sx: 0.8, sy: 0.8, o: 0 }], [gone + 1, { y: 44 * (1 - top) + 6, sx: 0.4, sy: 0.4, o: 0 }], [gone + 2, { y: 44 * (1 - top), sx: 0.5, sy: 0.5, o: 0.8 }]],
    };
  });

/** A light that goes on and off. */
const light = (every: number): Track => ({ part: ".bulb", every, ease: "even", keys: [[0, { o: 1 }], [every / 2 - 1, { o: 1 }], [every / 2, { o: 0.25 }], [every - 1, { o: 0.25 }]] });

/**
 * Parts only one or two mascots have, moving once in `every` frames: the volcano's smoke and flag,
 * the glow round lava (`.glow`, which useFlipbook.ts draws), the rings of a speaker cone and the
 * comet's tail. The smoke starts and ends at nothing, so it is the one part not at rest at frame 0.
 */
const signature = (every: number): Track[] => [
  ...[0, 1, 2].map((i): Track => ({ part: `.puff:nth-of-type(${i + 1})`, every, late: Math.round((i * every) / 3), ease: "even", keys: [[0, { y: 18, sx: 0.5, sy: 0.5, o: 0 }], [Math.round(every * 0.3), { y: 7, sx: 0.8, sy: 0.8, o: 0.65 }], [every - 1, { y: -14, sx: 1.15, sy: 1.15, o: 0 }]] })),
  { part: ".flag", every, keys: [[0, {}], [every / 4, { r: -9, sx: 0.82 }], [every / 2, {}], [(every * 3) / 4, { r: 6, sx: 0.9 }]] },
  { part: ".glow", every, keys: [[0, { o: 1 }], [every / 2, { o: 0.3 }]] },
  { part: ".pulse:not(.p2)", every, keys: [[0, {}], [every / 2, { sx: 1.07, sy: 1.07 }]] },
  { part: ".pulse.p2", every, keys: [[0, {}], [every / 2, { sx: 0.92, sy: 0.92 }]] },
  { part: ".tailc", origin: "0 100%", every, keys: [[0, {}], [every / 2, { sx: 1.06, sy: 1.06 }]] },
];
/** Lava brightening and dimming. */
const molten = (every: number): Track[] => [".lava", ".lavaf"].map((part) => ({ part, every, keys: [[0, { o: 1 }], [every / 2, { o: 0.5 }]] }));
/** Two short legs on the march. */
const steps = (every: number): Track[] => [".legL", ".legR"].map((part, i) => ({ part, every, late: (i * every) / 2, ease: "even", keys: [[0, {}], [every / 2 - 1, {}], [every / 2, { y: -5 }], [every - 1, { y: -5 }]] }));

export const CLIPS: Record<MascotState, Clip> = {
  // Breathes. The blinks and the looks to either side are poses, put in by `playlist`.
  idle: {
    frames: 24,
    fps: 5,
    loop: LOOP,
    stands: STANDS,
    tracks: [
      { part: ".body", origin: FEET, all: true, keys: [[0, {}], [6, { sx: 1.02, sy: 0.97 }], [12, {}], [13, {}], [14, { sx: 1.02, sy: 0.97 }], [15, { sx: 1.02, sy: 0.97 }], [16, { r: -1.5, sy: 0.985 }], [17, { r: -3 }], [18, { r: -3, sx: 1.01, sy: 0.985 }], [19, { r: -3 }], [20, { r: 1.5, sy: 0.985 }], [21, { r: 3 }], [22, { r: 3, sx: 1.01, sy: 0.985 }], [23, { r: 3 }]] },
      { part: ".eyes", ease: "even", all: true, keys: [[0, {}], [11, {}], [12, { sy: 0.5 }], [13, { sy: 0.1 }], [14, { sy: 0.5 }], [15, { sy: 0.1 }], [16, { x: -5, sy: 0.7 }], [17, { x: -9 }], [18, { x: -9 }], [19, { x: -9, sy: 0.1 }], [20, { x: 5, sy: 0.7 }], [21, { x: 9 }], [22, { x: 9 }], [23, { x: 9, sy: 0.1 }]] },
      { part: ".armL", origin: TOP_RIGHT, keys: [[0, {}], [6, { r: 8 }]] },
      { part: ".armR", origin: TOP_LEFT, keys: [[0, {}], [6, { r: -8 }]] },
      { part: ".top", all: true, keys: [[0, {}], [3, { r: -2, x: -1 }], [9, { r: 2, x: 1 }], [12, {}], [13, {}], [14, {}], [15, {}], [16, { r: -2, x: -1 }], [17, { r: -4, x: -2 }], [19, { r: -4, x: -2 }], [20, { r: 2, x: 1 }], [21, { r: 4, x: 2 }], [23, { r: 4, x: 2 }]] },
      { part: ".ring", all: true, keys: [[0, {}], [3, { r: -8 }], [9, { r: 8 }], [12, {}], [15, {}], [16, { r: -14 }], [17, { r: -26 }], [19, { r: -26 }], [20, { r: 14 }], [21, { r: 26 }], [23, { r: 26 }]] },
      { part: ".pupil", ease: "even", all: true, keys: [[0, {}], [16, {}], [17, { sx: 1.7 }], [19, { sx: 1.7 }], [20, {}], [21, { sx: 1.7 }], [23, { sx: 1.7 }]] },
      { part: ".tl.t3", keys: [[0, {}], [8, {}], [10, { y: -6 }]] },
      // The ear flicks along with one of the two blinks.
      { part: ".earR", ease: "even", all: true, keys: [[0, {}], [13, {}], [14, { r: 12 }], [15, { r: -5 }], [16, {}]] },
      ...CALM_EXTRAS,
      ...rising(LOOP),
      ...signature(LOOP),
      ...molten(LOOP),
    ],
  },
  // Two sways to the clip, a bounce on every beat (six frames), and a note for each sway.
  music: {
    frames: 24,
    fps: 14,
    tracks: [
      { part: ".body", origin: FEET, every: 12, keys: [[0, { r: -6, sx: 1.04, sy: 0.96 }], [3, { y: -12, r: -2, sx: 0.98, sy: 1.03 }], [6, { r: 6, sx: 1.04, sy: 0.96 }], [9, { y: -12, r: 2, sx: 0.98, sy: 1.03 }]] },
      { part: ".shadow", origin: MIDDLE, every: 6, keys: [[0, {}], [3, { sx: 0.8, sy: 0.8, o: 0.6 }], [5, { o: 0.9 }]] },
      { part: ".armL", origin: TOP_RIGHT, every: 12, keys: [[0, { r: 18 }], [6, { r: -52 }]] },
      { part: ".armR", origin: TOP_LEFT, every: 12, keys: [[0, { r: -52 }], [6, { r: 18 }]] },
      ...[0, 12].map((late, i): Track => ({ part: `.note:nth-of-type(${i + 1})`, ease: "even", late, keys: [[0, { y: 8, o: 0 }], [4, { x: 2, y: -2, o: 1 }], [14, { x: 9, y: -26, r: 7, o: 1 }], [20, { x: 14, y: -38, r: 11, o: 0 }], [23, { y: 8, o: 0 }]] })),
      { part: ".eyes", ease: "even", quick: true, keys: [[0, {}], [9, {}], [10, { sy: 0.1 }], [11, {}]] },
      { part: ".top", every: 12, keys: [[0, { r: 4 }], [6, { r: -4 }]] },
      { part: ".ring", ease: "even", keys: [[0, {}], [23, { r: 345 }]] },
      { part: ".sheen", every: 12, keys: [[0, { r: -46 }], [6, { r: 52 }]] },
      { part: ".djL", every: 12, keys: [[0, { r: -16 }], [6, { r: 18 }]] },
      { part: ".djR", every: 6, keys: [[0, {}], [3, { x: -3, y: 5 }]] },
      { part: ".fader", keys: [[0, { x: -26 }], [12, { x: 26 }]] },
      { part: ".reel", every: 12, keys: [[0, { r: -50 }], [6, { r: 140 }]] },
      { part: ".tail", every: 12, keys: [[0, { r: -8 }], [6, { r: 14 }]] },
      { part: ".earL", origin: "80% 100%", every: 6, keys: [[0, {}], [2, { r: -9 }], [4, { r: 3 }]] },
      { part: ".earR", every: 6, keys: [[0, {}], [2, { r: 9 }], [4, { r: -3 }]] },
      { part: ".lfL", every: 6, keys: [[0, { r: 4 }], [3, { r: -10 }]] },
      { part: ".lfR", every: 6, keys: [[0, { r: -4 }], [3, { r: 10 }]] },
      { part: ".flick", every: 6, keys: [[0, {}], [3, { sx: 0.95, sy: 1.07 }]] },
      { part: ".wv:nth-of-type(odd)", every: 6, keys: [[0, { sy: 0.4 }], [3, { sy: 1.4 }]] },
      { part: ".wv:nth-of-type(even)", every: 6, keys: [[0, { sy: 1.4 }], [3, { sy: 0.4 }]] },
      { part: ".rays", ease: "even", keys: [[0, {}], [23, { r: 43.1 }]] },
      ...rising(12),
      light(6),
      { part: ".inner", every: 12, keys: [[0, { r: -30 }], [6, { r: 30 }]] },
      { part: ".corona", every: 6, keys: [[0, {}], [3, { sx: 1.14, sy: 1.14 }]] },
      // On the beat. The drawing says what this one turns about: it plays the record here.
      { part: ".tone", every: 6, keys: [[0, {}], [3, { r: 6 }]] },
      { part: ".needle", every: 12, keys: [[0, { r: -60 }], [6, { r: 8 }]] },
      { part: ".sprig", every: 12, keys: [[0, { r: -10 }], [6, { r: 8 }]] },
      { part: ".leaf", every: 12, keys: [[0, { r: -10 }], [6, { r: 8 }]] },
      { part: ".spark", every: 12, keys: [[0, {}], [6, { sx: 0.3, sy: 0.3, o: 0.2 }], [11, { o: 1 }]] },
      ...signature(12),
      ...molten(6),
      ...steps(12),
    ],
  },
  // The arms tap in turn, the three dots hop one after another, and the eyes follow the words.
  typing: {
    frames: 16,
    fps: 14,
    tracks: [
      { part: ".body", origin: FEET, every: 4, keys: [[0, {}], [2, { y: 1.5, sx: 1.006, sy: 0.99 }]] },
      { part: ".armL", origin: "50% 0", every: 4, keys: [[0, {}], [2, { y: -8, r: 6 }]] },
      { part: ".armR", origin: "50% 0", every: 4, late: 2, keys: [[0, {}], [2, { y: -8, r: -6 }]] },
      ...[0, 2, 4].map((late, i): Track => ({ part: `.dot:nth-of-type(${i + 1})`, late, keys: [[0, {}], [3, { y: -7 }], [6, {}]] })),
      { part: ".eyes", ease: "even", keys: [[0, { x: -3, y: 2 }], [8, { x: 3, y: 2 }], [11, { x: 3, y: 2 }], [12, { y: 2, sy: 0.1 }], [13, { x: -3, y: 2 }]] },
      { part: ".cur", every: 8, ease: "even", keys: [[0, { o: 1 }], [3, { o: 1 }], [4, { o: 0.35 }], [7, { o: 0.35 }]] },
      { part: ".top", every: 8, keys: [[0, { r: -1.5 }], [4, { r: 1.5 }]] },
      { part: ".ring", ease: "even", keys: [[0, {}], [15, { r: 337.5 }]] },
      { part: ".flick", every: 8, keys: [[0, {}], [4, { sx: 0.96, sy: 1.06 }]] },
      { part: ".tail", keys: [[0, { r: -5 }], [8, { r: 9 }]] },
      { part: ".wv:nth-of-type(odd)", every: 8, keys: [[0, { sy: 0.6 }], [4, { sy: 1.15 }]] },
      { part: ".wv:nth-of-type(even)", every: 8, keys: [[0, { sy: 1.15 }], [4, { sy: 0.6 }]] },
      { part: ".tl.t0", every: 8, keys: [[0, {}], [2, { y: -4 }], [4, {}]] },
      { part: ".tl.t1", every: 8, late: 2, keys: [[0, {}], [2, { y: -4 }], [4, {}]] },
      ...rising(16),
      light(4),
      { part: ".sheen", keys: [[0, { r: -32 }], [8, { r: 32 }]] },
      { part: ".inner", keys: [[0, { r: -24 }], [8, { r: 24 }]] },
      { part: ".lfL", every: 8, keys: [[0, { r: 4 }], [4, { r: -8 }]] },
      { part: ".lfR", every: 8, keys: [[0, { r: -4 }], [4, { r: 8 }]] },
      { part: ".rays", ease: "even", keys: [[0, {}], [15, { r: 42.2 }]] },
      { part: ".tone", origin: TOP_RIGHT, keys: [[0, {}], [8, { r: 5 }]] },
      { part: ".needle", every: 8, keys: [[0, { r: -8 }], [4, { r: 10 }]] },
      { part: ".sprig", keys: [[0, { r: -6 }], [8, { r: 4 }]] },
      { part: ".leaf", keys: [[0, { r: -6 }], [8, { r: 4 }]] },
      ...signature(16),
      ...molten(8),
      ...steps(8),
    ],
  },
  // Two jumps, flat on landing and long in the air, arms waving, confetti all the while.
  cheer: {
    frames: 24,
    fps: 17,
    tracks: [
      { part: ".cn:not(.cn-k-cube) .body", origin: FEET, every: 12, keys: [[0, { sx: 1.07, sy: 0.9 }], [2, { y: -10, sx: 0.96, sy: 1.06 }], [5, { y: -26, sx: 0.98, sy: 1.03 }], [7, { y: -24 }], [10, { y: -4, sx: 0.98, sy: 1.03 }]] },
      { part: ".shadow", origin: MIDDLE, every: 12, keys: [[0, { sx: 1.04, o: 1 }], [6, { sx: 0.68, sy: 0.7, o: 0.5 }]] },
      { part: ".armL", origin: "100% 100%", every: 6, keys: [[0, { r: -8 }], [3, { r: 18 }]] },
      { part: ".armR", origin: "0 100%", every: 6, keys: [[0, { r: 8 }], [3, { r: -18 }]] },
      ...BITS.map(([x, y], i): Track => ({ part: `.bit:nth-of-type(${i + 1})`, origin: MIDDLE, ease: "even", late: (i * 5) % 24, keys: [[0, { o: 0 }], [1, { x: x * 0.1, y: y * 0.1, o: 1 }], [5, { x: x * 0.55, y: y * 0.6, r: 90, o: 1 }], [12, { x: x * 0.88, y: y * 0.95, r: 180, o: 1 }], [19, { x, y: y * 0.9, r: 260, o: 0 }], [23, { o: 0 }]] })),
      ...[0, 2, 4, 6].map((late, i): Track => ({ part: `.cn-k-cube .tl.t${i}`, every: 12, late, keys: [[0, { y: 5 }], [5, { y: -22 }]] })),
      ...[".acc", ".hl2"].map((part): Track => ({ part: `.cn-k-cairn .top ${part}`, every: 12, keys: [[0, {}], [6, { y: -16 }]] })),
      { part: ".tail", every: 12, keys: [[0, { r: -8 }], [6, { r: 14 }]] },
      { part: ".flick", every: 6, keys: [[0, {}], [3, { sx: 0.95, sy: 1.07 }]] },
      { part: ".wv:nth-of-type(odd)", every: 6, keys: [[0, { sy: 0.4 }], [3, { sy: 1.4 }]] },
      { part: ".wv:nth-of-type(even)", every: 6, keys: [[0, { sy: 1.4 }], [3, { sy: 0.4 }]] },
      { part: ".rays", ease: "even", keys: [[0, {}], [23, { r: 43.1 }]] },
      { part: ".ring", every: 12, keys: [[0, { r: -24 }], [6, { r: 24 }]] },
      ...rising(12),
      light(6),
      { part: ".sheen", every: 12, keys: [[0, { r: -40 }], [6, { r: 40 }]] },
      { part: ".inner", every: 12, keys: [[0, { r: -30 }], [6, { r: 30 }]] },
      // Held up, as they are drawn for a cheer.
      { part: ".lfL", every: 6, keys: [[0, { r: 38 }], [3, { r: 18 }]] },
      { part: ".lfR", every: 6, keys: [[0, { r: -38 }], [3, { r: -18 }]] },
      { part: ".tone", origin: TOP_RIGHT, every: 12, keys: [[0, {}], [6, { r: 9 }]] },
      { part: ".needle", every: 12, keys: [[0, { r: -50 }], [6, { r: 10 }]] },
      { part: ".sprig", every: 12, keys: [[0, { r: -12 }], [6, { r: 10 }]] },
      ...signature(12),
      ...molten(6),
      ...steps(6),
    ],
  },
  // Shivers, with drops running down one after another and steam going up.
  hot: {
    frames: 16,
    fps: 12,
    tracks: [
      { part: ".body", every: 2, ease: "even", keys: [[0, { x: -2 }], [1, { x: 2 }]] },
      ...[0, 5, 10].map((late, i): Track => ({ part: `.drop:nth-of-type(${i + 1})`, late, ease: "even", keys: [[0, { y: -4, o: 0 }], [2, { y: -2, o: 1 }], [8, { y: 20, o: 1 }], [13, { y: 46, o: 0 }], [15, { y: -4, o: 0 }]] })),
      ...[0, 8].map((late, i): Track => ({ part: `.steam:nth-of-type(${i + 1})`, late, ease: "even", keys: [[0, { y: 6, o: 0 }], [4, { y: -2, o: 0.8 }], [9, { y: -12, o: 0.6 }], [14, { y: -22, o: 0 }], [15, { y: 6, o: 0 }]] })),
      { part: ".cn:not(.cn-k-wave) .heat", keys: [[0, { o: 0.5 }], [8, { o: 0.82 }]] },
      { part: ".eyes", ease: "even", keys: [[0, {}], [11, {}], [12, { sy: 0.1 }], [13, {}]] },
      { part: ".flick", every: 4, keys: [[0, {}], [2, { sx: 0.94, sy: 1.1 }]] },
      { part: ".wv:nth-of-type(odd)", every: 2, ease: "even", keys: [[0, { sy: 0.5 }], [1, { sy: 1.4 }]] },
      { part: ".wv:nth-of-type(even)", every: 2, ease: "even", keys: [[0, { sy: 1.4 }], [1, { sy: 0.5 }]] },
      { part: ".rays", ease: "even", keys: [[0, {}], [15, { r: 42.2 }]] },
      ...rising(8),
      light(4),
      // Against the red end of its scale.
      { part: ".needle", every: 2, ease: "even", keys: [[0, { r: 28 }], [1, { r: 36 }]] },
      ...signature(8),
      ...molten(4),
      ...steps(4),
    ],
  },
  // One slow breath. The drawing's own three "z"s are 8 px tall on the small buddy, so the strip
  // leaves them out: one that can be read rises beside it as a single piece (mascots.css).
  nap: {
    frames: 24,
    fps: 6,
    tracks: [
      { part: ".body", origin: FEET, keys: [[0, {}], [12, { sx: 1.03, sy: 0.965 }]] },
      { part: ".top", keys: [[0, {}], [12, { r: -5, y: 2 }]] },
      { part: ".z", keys: [[0, { o: 0 }]] },
      ...signature(24),
      { part: ".cn-k-cube .tl.t2", keys: [[0, {}], [12, { y: -6 }]] },
      { part: ".cn-k-cube .tl.t3", late: 12, keys: [[0, {}], [12, { y: -6 }]] },
      { part: ".spark", keys: [[0, {}], [12, { sx: 0.3, sy: 0.3, o: 0.2 }], [23, { o: 1 }]] },
      { part: ".flick", every: 12, keys: [[0, {}], [6, { sx: 0.97, sy: 1.04 }]] },
    ],
  },
};

/**
 * The nervous face for a hold on Sleep or Shut down: the hot clip without its heat. The drawing's
 * brows are turned over by `.cn-worried` in mascots.css. A small tremble and darting eyes.
 */
const WORRIED: Clip = {
  ...CLIPS.hot,
  tracks: [
    ...CLIPS.hot.tracks.filter(({ part }) => !/^\.(body|eyes)$|heat/.test(part)),
    { part: ".body", every: 4, keys: [[0, { x: -1 }], [2, { x: 1 }]] },
    { part: ".eyes", ease: "even", keys: [[0, { x: -4 }], [6, { x: -4 }], [7, { x: 4 }], [13, { x: 4 }], [14, { sy: 0.1 }]] },
  ],
};

/** A GPU running hot: the worried face, a thin red over it, and sweat. */
const WARM: Clip = { ...WORRIED, tracks: [...WORRIED.tracks, { part: ".heat", keys: [[0, { o: 0.14 }], [8, { o: 0.28 }]] }] };

/**
 * Hot for a while now: slumped, eyes half shut, panting, one arm fanning, and a drop now and then.
 * It may stay up for hours, so little of it moves, and slowly.
 */
const TIRED: Clip = {
  frames: 16,
  fps: 5,
  tracks: [
    { part: ".body", origin: FEET, keys: [[0, { sx: 1.05, sy: 0.93, r: 2 }], [8, { sx: 1.07, sy: 0.9, r: 2 }]] },
    { part: ".eyes", ease: "even", keys: [[0, { y: 3, sy: 0.6 }], [13, { y: 3, sy: 0.6 }], [14, { y: 3, sy: 0.2 }], [15, { y: 3, sy: 0.2 }]] },
    { part: ".eyes ~ ellipse", every: 8, keys: [[0, { sy: 0.7 }], [4, { sx: 1.25, sy: 1.15 }]] },
    { part: ".armR", origin: TOP_LEFT, every: 4, keys: [[0, { r: -70 }], [2, { r: -105 }]] },
    { part: ".drop:nth-of-type(1)", ease: "even", keys: [[0, { y: -4, o: 0 }], [3, { o: 1 }], [9, { y: 24, o: 1 }], [13, { y: 40, o: 0 }]] },
    { part: ".drop:nth-of-type(2)", keys: [[0, { o: 0 }]] },
    { part: ".drop:nth-of-type(3)", keys: [[0, { o: 0 }]] },
    { part: ".heat", keys: [[0, { o: 0.12 }]] },
    { part: ".needle", keys: [[0, { r: 32 }]] },
    ...rising(16),
    ...signature(16),
    ...molten(16),
  ],
};

/** A part that moves this much less. */
const lessOf = ({ x, y, r, sx, sy, o }: Move, share: number): Move => {
  const part = (value: number | undefined, rest: number) => (value === undefined ? undefined : rest + (value - rest) * share);
  return { x: part(x, 0), y: part(y, 0), r: part(r, 0), sx: part(sx, 1), sy: part(sy, 1), o };
};
/** Music beside a running work phase: half the pace, and a small sway in place of a dance. */
const CALM_MUSIC: Clip = {
  ...CLIPS.music,
  fps: CLIPS.music.fps / 2,
  tracks: CLIPS.music.tracks.map((track) => (/^\.(body|arm[LR]|shadow|wv.*|tail|ear[LR]|lf[LR]|dj[LR]|needle|sprig|leaf|sheen)$/.test(track.part) ? { ...track, keys: track.keys.map(([frame, move]) => [frame, lessOf(move, 0.35)] as const) } : track)),
};

/**
 * A different way to show a state. For `hot`: `worried` is nerves and not heat, `warm` is worried
 * about the heat, and `tired` is worn out by it. For `music`: `calm` is a small sway.
 */
export type Variant = "worried" | "warm" | "tired" | "calm";
const VARIANTS: Partial<Record<MascotState, Partial<Record<Variant, Clip>>>> = { hot: { worried: WORRIED, warm: WARM, tired: TIRED }, music: { calm: CALM_MUSIC } };

/** Drawn larger than this many pixels across, a mascot is big: its strip has to be a cheaper one. */
const BIG = 100;
/**
 * A big mascot's strip has down to half the pixels each way (`pixelsOf`), which the page stretches,
 * fewer frames for music and the cheer, and no held faces beside it. The browser keeps several copies of a canvas, so a
 * whole strip at 230 px took four times the 8 MB of its pixels.
 */
export const isBig = (size: number) => size > BIG;
/** The frames of the long clips for a big mascot, and their pace against the whole clip's: music keeps its beat, and a cheer makes 14 frames a second. */
const THINNED: Partial<Record<MascotState, { frames: number; pace: number }>> = { music: { frames: 16, pace: 1 }, cheer: { frames: 16, pace: 21 / 17 } };

/** The clip of a state, for a mascot of that size. */
export function clipOf(state: MascotState, variant?: Variant, size = 0): Clip {
  const clip = (variant && VARIANTS[state]?.[variant]) || CLIPS[state];
  const thinned = isBig(size) ? THINNED[state] : undefined;
  if (!thinned) return clip;
  const { frames, pace } = thinned;
  return { ...clip, frames, fps: (clip.fps * pace * frames) / clip.frames, keyed: clip.frames };
}

/* ---------- The held faces ---------- */

/** The drawings the faces are posed from. */
export const FACE_SOURCES = {
  A: { state: "idle" },
  B: { state: "cheer" },
  C: { state: "music" },
  D: { state: "hot", variant: "worried" },
} as const satisfies Record<string, { state: MascotState; variant?: Variant }>;
type Source = keyof typeof FACE_SOURCES;

/** A part and where it is, in one held face. The parts `eye`, `brow` and `mouth` are marked by useFlipbook.ts. */
type Held = readonly (readonly [part: string, move: Move])[];
const NO_SWEAT: Held = [[".drop", { o: 0 }]];
const NO_BROWS: Held = [[".brow", { o: 0 }]];
/** One held picture for each frame. Each drawing brings its own things along: headphones, raised arms. */
const FACE_POSES: readonly { from: Source; held: Held }[] = [
  // Happy: the cheer, without its confetti.
  { from: "B", held: [[".bit", { o: 0 }], [".body", { y: -3 }]] },
  // Surprised, by the music: wide eyes.
  { from: "C", held: [[".note", { o: 0 }], [".eye", { sx: 1.5, sy: 1.6 }], [".mouth", { sx: 0.7, sy: 1.7 }], [".body", { sx: 0.97, sy: 1.04 }]] },
  // Wince: eyes pinched, brows down on them, a flat mouth.
  { from: "D", held: [...NO_SWEAT, [".eye", { sx: 1.6, sy: 0.3 }], [".brow:not([transform])", { y: 3 }], [".browL[transform]", { y: 3, r: 12 }], [".browR[transform]", { y: 3, r: -28 }], [".mouth", { sx: 2, sy: 0.5 }]] },
  { from: "A", held: [[".eyeR", { sx: 1.5, sy: 0.22 }], [".body", { r: 4 }]] },
  // A yawn opens in two steps.
  { from: "D", held: [...NO_SWEAT, ...NO_BROWS, [".eye", { sx: 1.3, sy: 0.5 }], [".mouth", { sx: 1.3, sy: 1.3 }]] },
  { from: "D", held: [...NO_SWEAT, ...NO_BROWS, [".eye", { sx: 1.6, sy: 0.22 }], [".mouth", { sx: 2, sy: 2.2 }], [".body", { sx: 0.97, sy: 1.04 }]] },
  // Focused: eyes narrowed, mouth straight.
  { from: "A", held: [[".eye", { sx: 1.15, sy: 0.55 }], [".mouth", { sx: 0.8, sy: 0.3 }], [".body", { sx: 0.98, sy: 1.03 }]] },
];
export const FACE_FRAMES = FACE_POSES.length;

/** Which frame is which face, and the one it goes through on the way, if any. */
export const FACES: Record<Face, { on: number; through?: number }> = {
  happy: { on: 0 },
  surprised: { on: 1 },
  wince: { on: 2 },
  wink: { on: 3 },
  yawn: { on: 5, through: 4 },
  focused: { on: 6 },
};
export type Face = "happy" | "surprised" | "wince" | "wink" | "yawn" | "focused";
/** What a big idle mascot, which has no held faces, shows for them: a pose of its own clip with the eyes shut. */
export const IDLE_FACES: Partial<Record<Face, { on: number; through?: number }>> = {
  happy: { on: IDLE.blink[0][1] },
  wince: { on: IDLE.blink[0][1] },
  wink: { on: IDLE.blink[0][1] },
  yawn: { on: IDLE.blink[0][1], through: IDLE.blink[0][0] },
};

/* ---------- The order the frames are shown in ---------- */

/** One frame on show, and for how long. */
export interface Step {
  frame: number;
  ms: number;
}

const between = (random: () => number, low: number, high: number) => low + random() * (high - low);

/**
 * The idle buddy's life, for ever: it breathes for 3 to 7 seconds, blinks (sometimes twice) or
 * looks to one side for a second or two, and breathes again. No two breaths take the same time,
 * so nothing comes round on a beat. It only leaves the loop at frames that have a pose to match.
 */
function* idleSteps(random: () => number): Generator<Step> {
  let at = 0;
  for (;;) {
    // Settles on what comes next first: a look starts from the top of a breath only.
    const looks = random() < 0.4;
    // It rests on until such a frame, so a little under the 7 seconds.
    const rest = between(random, 3000, looks ? 4100 : 5500);
    let rested = 0;
    let pace = between(random, 170, 240);
    do {
      yield { frame: at, ms: pace };
      rested += pace;
      at = (at + 1) % LOOP;
      if (at === 0) pace = between(random, 170, 240);
    } while (rested < rest || !(at === 0 || (at === 6 && !looks)));
    if (looks) {
      const { turn, hold, shut } = random() < 0.5 ? IDLE.left : IDLE.right;
      yield { frame: turn, ms: 70 };
      const until = between(random, 1000, 2000);
      const blinks = random() < 0.6 ? between(random, 300, until - 300) : Infinity;
      let blinked = false;
      for (let held = 0, i = 0; held < until; i++) {
        if (!blinked && held >= blinks) {
          blinked = true;
          yield { frame: shut, ms: 110 };
          held += 110;
        }
        const ms = Math.min(between(random, 260, 420), Math.max(60, until - held));
        yield { frame: hold[i % 2]!, ms };
        held += ms;
      }
      yield { frame: turn, ms: 70 };
    } else {
      const [half, shut] = IDLE.blink[at === 6 ? 6 : 0];
      const times = random() < 0.2 ? 2 : 1;
      for (let i = 0; i < times; i++) {
        if (i > 0) yield { frame: at, ms: 130 };
        yield { frame: half, ms: 50 };
        yield { frame: shut, ms: 90 };
        yield { frame: half, ms: 60 };
      }
    }
  }
}

/** Eyes and head turned to one side for as long as something is there to look at, with a blink now and then. */
function* lookSteps(side: Gaze, random: () => number): Generator<Step> {
  const { turn, hold, shut } = IDLE[side];
  yield { frame: turn, ms: 70 };
  for (;;) {
    const until = between(random, 2000, 4500);
    for (let held = 0, i = 0; held < until; i++) {
      const ms = between(random, 260, 420);
      yield { frame: hold[i % 2]!, ms };
      held += ms;
    }
    yield { frame: shut, ms: 110 };
  }
}

/** Sleep: the same slow breath, but each one takes its own time. */
function* napSteps(random: () => number): Generator<Step> {
  for (;;) {
    const ms = between(random, 150, 230);
    for (let frame = 0; frame < CLIPS.nap.frames; frame++) yield { frame, ms };
  }
}

/** The side something worth watching is on. */
export type Gaze = "left" | "right";

/**
 * What a state's frames are played in, or null for a clip that just goes round and round. With a
 * `gaze` an idle buddy keeps looking to that side, in the poses it glances with. The other states
 * have no such poses: they carry on.
 */
export const playlist = (state: MascotState, random: () => number, gaze?: Gaze): Generator<Step> | null =>
  state === "idle" ? (gaze ? lookSteps(gaze, random) : idleSteps(random)) : state === "nap" ? napSteps(random) : null;

/** The next steps of a playlist, at least `ms` long together. */
export function nextSteps(list: Generator<Step>, ms: number): Step[] {
  const steps: Step[] = [];
  for (let total = 0; total < ms; ) {
    const { value, done } = list.next();
    if (done) break;
    steps.push(value);
    total += value.ms;
  }
  return steps;
}

/* ---------- Posing and drawing the frames ---------- */

const REST = { x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 };

/** Where a track's part is at a frame: the keys on either side of it, blended, going round at the end. */
export function moveAt(track: Track, frame: number, frames: number): Required<Move> {
  const every = track.every ?? frames;
  const at = (((frame - (track.late ?? 0)) % every) + every) % every;
  const next = track.keys.findIndex(([key]) => key > at);
  const from = track.keys[(next === -1 ? track.keys.length : next) - 1] ?? track.keys[track.keys.length - 1];
  const to = track.keys[next === -1 ? 0 : next];
  if (!from || !to) return REST;
  const length = (to[0] - from[0] + every) % every || every;
  const even = ((at - from[0] + every) % every) / length;
  const share = track.ease === "even" ? even : (1 - Math.cos(even * Math.PI)) / 2;
  const blend = (name: keyof Move) => {
    const a = from[1][name] ?? REST[name];
    return a + ((to[1][name] ?? REST[name]) - a) * share;
  };
  return { x: blend("x"), y: blend("y"), r: blend("r"), sx: blend("sx"), sy: blend("sy"), o: blend("o") };
}

/** Where a track's part is at a frame of a clip, whose poses outside the loop follow the loop's. */
export function poseAt(clip: Clip, track: Track, frame: number): Required<Move> {
  if (clip.keyed !== undefined) {
    const at = (frame * clip.keyed) / clip.frames;
    return moveAt(track, track.quick ? Math.floor(at) : at, clip.keyed);
  }
  if (clip.loop === undefined || track.all) return moveAt(track, frame, clip.frames);
  return moveAt(track, frame < clip.loop ? frame : (clip.stands?.[frame - clip.loop] ?? 0), clip.loop);
}

const short = (value: number) => String(Math.round(value * 1000) / 1000 || 0);

/** A place as CSS, or nothing when the part is at rest. */
function moveCss(move: Required<Move>, track: Track): string {
  const steps = [
    move.x || move.y ? `translate(${short(move.x)}px,${short(move.y)}px)` : "",
    move.r ? `rotate(${short(move.r)}deg)` : "",
    move.sx !== 1 || move.sy !== 1 ? `scale(${short(move.sx)},${short(move.sy)})` : "",
  ].filter(Boolean);
  const css = steps.length ? [`transform:${steps.join(" ")}`] : [];
  if (steps.length && track.origin) css.push(`transform-origin:${track.origin}`);
  if (track.keys.some(([, key]) => key.o !== undefined)) css.push(`opacity:${short(move.o)}`);
  return css.join(";");
}

/** The pose of every frame, as CSS. Frame 3's rules start with `.f3`; frames posed alike share a rule. */
export function poseCss(clip: Clip): string {
  return clip.tracks
    .map((track) => {
      const alike = new Map<string, string[]>();
      for (let frame = 0; frame < clip.frames; frame++) {
        const css = moveCss(poseAt(clip, track, frame), track);
        if (css) alike.set(css, [...(alike.get(css) ?? []), `.f${frame} ${track.part}`]);
      }
      return [...alike].map(([css, where]) => `${where.join(",")}{${css}}`).join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

/** Room round the mascot in each frame, for what reaches past its edges: a jump, notes, confetti. */
export const padOf = (size: number) => Math.ceil(size / 8);
/** The side of one frame, as it stands on the page. */
export const cellOf = (size: number) => size + 2 * padOf(size);
/** No frame that is made smaller goes below this: at 150 px, half the pixels blurred the face. */
const FEWEST_PIXELS = 132;
/** The side of one frame in the strip's own pixels: half as many from 210 px up, and all of them at 76 px. */
export const pixelsOf = (size: number) => Math.min(cellOf(size), Math.max(FEWEST_PIXELS, Math.ceil(cellOf(size) / 2)));

/** A mascot's drawing, freed from the page: nothing in it needs the page's styles any more. */
export interface Drawing {
  /** The class names of its outermost element, which the clips' selectors may use. */
  className: string;
  /** Everything inside its outermost element. */
  body: string;
  /** Gradients and clips, which all the frames share. */
  defs: string;
  /** The classes `body` uses for its colours. One class each, so a pose always wins over them. */
  css: string;
}

/** Frames side by side in one picture. */
function sideBySide(size: number, frames: readonly Drawing[], drawings: readonly Drawing[], poses: string): string {
  const cell = cellOf(size), pad = padOf(size), pixels = pixelsOf(size), width = cell * frames.length;
  const cells = frames.map((drawing, i) =>
    // Two boxes: the outer one cuts the frame off from its neighbours, the inner one keeps the
    // drawing's own 0 to 240 units, which older browsers need for turning about a point.
    `<svg class="f${i}" x="${i * cell}" width="${cell}" height="${cell}"><svg class="${drawing.className}" x="${pad}" y="${pad}" width="${size}" height="${size}" viewBox="0 0 240 240" overflow="visible">${drawing.body}</svg></svg>`);
  const all = (part: "css" | "defs", between: string) => drawings.map((drawing) => drawing[part]).join(between);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels * frames.length}" height="${pixels}" viewBox="0 0 ${width} ${cell}"><style>svg *{transform-box:fill-box}\n${all("css", "\n")}\n${poses}</style><defs>${all("defs", "")}</defs>${cells.join("")}</svg>`;
}

/** The whole strip of a clip. */
export const stripSvg = (drawing: Drawing, clip: Clip, size: number): string =>
  sideBySide(size, Array.from({ length: clip.frames }, () => drawing), [drawing], poseCss(clip));

/** The strip of held faces. The drawings must not share the names of their classes and gradients. */
export function facesSvg(drawings: Record<Source, Drawing>, size: number): string {
  const css = FACE_POSES.flatMap(({ held }, i) =>
    held.map(([part, move]) => `.f${i} ${part}{${moveCss({ ...REST, ...move }, { part, origin: part === ".body" ? FEET : MIDDLE, keys: [[0, move]] })}}`));
  return sideBySide(size, FACE_POSES.map(({ from }) => drawings[from]), Object.values(drawings), css.join("\n"));
}
