import type { LookId } from "../looks/ids";

/*
 * Which mascots there are, by id, without their drawings: settings and tests can read this
 * without loading all 39 pictures. `registry.test.ts` checks every id here is a real mascot.
 */

/** The thirteen characters, each with its three versions in order. The first eight belong to a look. */
export const FAMILIES = [
  ["wave", "waveB", "waveC"],
  ["dial", "dialB", "dialC"],
  ["wisp", "wispB", "wispC"],
  ["cube", "cubeB", "cubeC"],
  ["sol", "solB", "solC"],
  ["disc", "discB", "discC"],
  ["drop", "dropB", "dropC"],
  ["glyph", "glyphB", "glyphC"],
  ["cairn", "cairnB", "cairnC"],
  ["mochi", "mochiB", "mochiC"],
  ["pip", "pipB", "pipC"],
  ["byte", "byteB", "byteC"],
  ["ember", "emberB", "emberC"],
] as const;
export type MascotId = (typeof FAMILIES)[number][number];

/** The mascot that was designed for each look. */
export const NATIVE: Record<LookId, MascotId> = {
  "green-room": "wave",
  "car-mode": "dial",
  aurora: "wisp",
  bento: "cube",
  canvas: "sol",
  vinyl: "disc",
  liquid: "drop",
  mono: "glyph",
};
