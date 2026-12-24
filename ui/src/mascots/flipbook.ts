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
  keys: readonly (readonly [frame: number, move: Move])[];
}

export interface Clip {
  frames: number;
  fps: number;
  tracks: readonly Track[];
}

const TOP_RIGHT = "100% 0";
const TOP_LEFT = "0 0";
const FEET = "50% 100%";
const MIDDLE = "50% 50%";

/** The confetti: where each piece flies to, in the order the engine draws them. */
const BITS = [[-70, -80], [70, -90], [-96, -30], [98, -40], [-40, -92], [36, -94], [-110, -70], [108, -76]] as const;

/** Parts only some mascots have, moving gently, for the calm states. */
const CALM_EXTRAS: readonly Track[] = [
  { part: ".tail", keys: [[0, {}], [6, { r: 12 }], [18, { r: -8 }]] },
  { part: ".sprig", keys: [[0, {}], [6, { r: -8 }], [18, { r: 3 }]] },
  { part: ".leaf", keys: [[0, {}], [6, { r: -8 }], [18, { r: 3 }]] },
  { part: ".flick", every: 8, keys: [[0, {}], [4, { sx: 0.96, sy: 1.06 }]] },
  { part: ".wv:nth-of-type(odd)", every: 12, keys: [[0, {}], [6, { sy: 0.5 }]] },
  { part: ".wv:nth-of-type(even)", every: 12, keys: [[0, {}], [3, { sy: 1.25 }], [9, { sy: 0.6 }]] },
  { part: ".spark", keys: [[0, {}], [12, { sx: 0.3, sy: 0.3, o: 0.2 }], [23, { o: 1 }]] },
];

export const CLIPS: Record<MascotState, Clip> = {
  // Sits, blinks, looks left, looks right, blinks. The body leans a little into each look.
  idle: {
    frames: 24,
    fps: 8,
    tracks: [
      { part: ".body", origin: FEET, keys: [[0, {}], [3, { sx: 1.015, sy: 0.985 }], [6, { r: -1.5, sy: 1.01 }], [10, { r: -1.5, sx: 1.02, sy: 0.98 }], [13, { r: 1.5, sy: 1.01 }], [18, { r: 1.5, sx: 1.02, sy: 0.98 }], [21, { sx: 1.02, sy: 0.975 }]] },
      { part: ".eyes", ease: "even", keys: [[0, {}], [2, {}], [3, { sy: 0.1 }], [4, {}], [5, {}], [6, { x: -4 }], [11, { x: -4 }], [12, { x: 0 }], [13, { x: 4 }], [18, { x: 4 }], [19, {}], [20, {}], [21, { sy: 0.1 }], [22, {}]] },
      { part: ".armL", origin: TOP_RIGHT, keys: [[0, {}], [6, { r: 7 }], [13, { r: -3 }], [18, { r: 4 }]] },
      { part: ".armR", origin: TOP_LEFT, keys: [[0, {}], [6, { r: 3 }], [13, { r: -7 }], [18, { r: -4 }]] },
      { part: ".top", keys: [[0, {}], [7, { r: -3, x: -1.5 }], [16, { r: 3, x: 1.5 }]] },
      { part: ".ring", keys: [[0, {}], [6, { r: -20 }], [11, { r: -20 }], [15, { r: 20 }], [19, { r: 20 }]] },
      { part: ".tl.t3", every: 24, keys: [[0, {}], [8, {}], [10, { y: -7 }], [12, {}]] },
      { part: ".earR", keys: [[0, {}], [14, {}], [15, { r: 10 }], [16, { r: -4 }], [17, {}]] },
      ...CALM_EXTRAS,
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
      { part: ".eyes", ease: "even", keys: [[0, {}], [9, {}], [10, { sy: 0.1 }], [11, {}]] },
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
    ],
  },
  // One slow breath, with three "z"s drifting up one after another.
  nap: {
    frames: 24,
    fps: 6,
    tracks: [
      { part: ".body", origin: FEET, keys: [[0, {}], [12, { sx: 1.03, sy: 0.965 }]] },
      { part: ".top", keys: [[0, {}], [12, { r: -5, y: 2 }]] },
      ...[0, 8, 16].map((late, i): Track => ({ part: `.z:nth-of-type(${i + 1})`, late, ease: "even", keys: [[0, { y: 10, sx: 0.6, sy: 0.6, o: 0 }], [5, { x: 5, y: 0, sx: 0.75, sy: 0.75, o: 0.9 }], [13, { x: 12, y: -18, sx: 0.95, sy: 0.95, o: 0.7 }], [20, { x: 20, y: -34, sx: 1.15, sy: 1.15, o: 0 }], [23, { y: 10, sx: 0.6, sy: 0.6, o: 0 }]] })),
      { part: ".cn-k-cube .tl.t2", keys: [[0, {}], [12, { y: -6 }]] },
      { part: ".cn-k-cube .tl.t3", late: 12, keys: [[0, {}], [12, { y: -6 }]] },
      { part: ".spark", keys: [[0, {}], [12, { sx: 0.3, sy: 0.3, o: 0.2 }], [23, { o: 1 }]] },
      { part: ".flick", every: 12, keys: [[0, {}], [6, { sx: 0.97, sy: 1.04 }]] },
    ],
  },
};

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
        const css = moveCss(moveAt(track, frame, clip.frames), track);
        if (css) alike.set(css, [...(alike.get(css) ?? []), `.f${frame} ${track.part}`]);
      }
      return [...alike].map(([css, where]) => `${where.join(",")}{${css}}`).join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

/** Room round the mascot in each frame, for what reaches past its edges: a jump, notes, confetti. */
export const padOf = (size: number) => Math.ceil(size / 8);
/** The side of one frame, in pixels. */
export const cellOf = (size: number) => size + 2 * padOf(size);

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

/** The whole strip: one picture, the frames side by side. */
export function stripSvg(drawing: Drawing, clip: Clip, size: number): string {
  const cell = cellOf(size), pad = padOf(size), width = cell * clip.frames;
  const frames = Array.from({ length: clip.frames }, (_, i) =>
    // Two boxes: the outer one cuts the frame off from its neighbours, the inner one keeps the
    // drawing's own 0 to 240 units, which older browsers need for turning about a point.
    `<svg class="f${i}" x="${i * cell}" width="${cell}" height="${cell}"><svg class="${drawing.className}" x="${pad}" y="${pad}" width="${size}" height="${size}" viewBox="0 0 240 240" overflow="visible">${drawing.body}</svg></svg>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${cell}" viewBox="0 0 ${width} ${cell}"><style>svg *{transform-box:fill-box}\n${drawing.css}\n${poseCss(clip)}</style><defs>${drawing.defs}</defs>${frames.join("")}</svg>`;
}
