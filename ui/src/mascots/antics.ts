import type { MascotState } from "./engine";

/**
 * Antics: the little things the buddy does now and then when nothing else is going on.
 * Each one moves the whole picture as one piece, with the keyframes `cn-antic-<name>` in
 * antics.css. A duration here must match the one there (antics.test.ts checks).
 */
export interface Antic {
  name: string;
  /** How long it takes, in milliseconds. */
  ms: number;
  /** Gentle enough for a sleeping buddy, which only shifts in its sleep. */
  gentle?: boolean;
}

export const ANTICS: readonly [Antic, ...Antic[]] = [
  { name: "spin", ms: 1200 },
  { name: "wiggle", ms: 900 },
  { name: "stretch-up", ms: 1600 },
  { name: "squash", ms: 1000 },
  { name: "hop-twice", ms: 1200 },
  { name: "look-around", ms: 3000 },
  { name: "walk", ms: 3600 },
  { name: "nod", ms: 1800, gentle: true },
  { name: "dip", ms: 2400, gentle: true },
];

/** The wait before the next antic: long enough that one is a small surprise. */
export const GAP_MIN_MS = 12_000;
export const GAP_MAX_MS = 30_000;

/** Antics are for the calm states only: anything else the buddy is doing matters more. */
export const canAntic = (state: MascotState): boolean => state === "idle" || state === "nap";

/** One antic at random, never the same one twice in a row. A nap keeps to the gentle ones. */
export function nextAntic(previous: string | null, random: () => number, state: MascotState = "idle"): Antic {
  const choices = ANTICS.filter((antic) => antic.name !== previous && (state !== "nap" || antic.gentle));
  return choices[Math.floor(random() * choices.length)] ?? ANTICS[0];
}

/** How long to wait before the next antic, in milliseconds. */
export const nextGapMs = (random: () => number): number => GAP_MIN_MS + random() * (GAP_MAX_MS - GAP_MIN_MS);
