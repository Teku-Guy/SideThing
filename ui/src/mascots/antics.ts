import type { MascotState } from "./engine";
import { FAMILIES, type MascotId } from "./families";

/**
 * Antics: the little things the buddy does now and then when nothing else is going on.
 * Each one moves the whole picture as one piece, with the keyframes `cn-antic-<name>` in
 * antics.css. A duration here must match the one there (antics.test.ts checks).
 */
export interface Antic {
  name: string;
  /** How long it takes, in milliseconds. */
  ms: number;
  /** The state it belongs to. A sleeper only shifts in its sleep, and a listener dances. */
  state: MascotState;
  /** Turns the picture over left to right for a moment, which no lettering survives. */
  mirrors?: boolean;
}

export const ANTICS: readonly [Antic, ...Antic[]] = [
  { name: "wiggle", ms: 900, state: "idle" },
  { name: "spin", ms: 1200, state: "idle", mirrors: true },
  { name: "stretch-up", ms: 1600, state: "idle" },
  { name: "squash", ms: 1000, state: "idle" },
  { name: "hop-twice", ms: 1200, state: "idle" },
  { name: "look-around", ms: 3000, state: "idle" },
  { name: "walk", ms: 4400, state: "idle" },
  { name: "nod", ms: 1800, state: "nap" },
  { name: "dip", ms: 2400, state: "nap" },
  { name: "roll-over", ms: 5000, state: "nap" },
  { name: "snore-puff", ms: 3200, state: "nap" },
  { name: "twitch", ms: 600, state: "nap" },
  { name: "big-bounce", ms: 1400, state: "music" },
  { name: "twirl", ms: 1000, state: "music", mirrors: true },
];

/** The wait before the next antic: long enough that one is a small surprise. */
export const GAP_MIN_MS = 12_000;
export const GAP_MAX_MS = 30_000;

/** Antics are for the calm states and for music: anything else the buddy is doing matters more. */
export const canAntic = (state: MascotState): boolean => ANTICS.some((antic) => antic.state === state);

/** The characters with letters, numbers or notes drawn on them, in all their versions: the wav file and the dial. */
const LETTERED: ReadonlySet<string> = new Set(FAMILIES.filter(([first]) => first === "wave" || first === "dial").flat());

/** One antic for the state at random, never the same one twice in a row. A mascot with lettering is never mirrored. */
export function nextAntic(previous: string | null, random: () => number, state: MascotState = "idle", kind?: MascotId): Antic {
  const fits = ANTICS.filter((antic) => antic.state === state && !(antic.mirrors && kind && LETTERED.has(kind)));
  // With only one that fits there is nothing to alternate with.
  const choices = fits.length > 1 ? fits.filter((antic) => antic.name !== previous) : fits;
  return choices[Math.floor(random() * choices.length)] ?? ANTICS[0];
}

/** How long to wait before the next antic, in milliseconds. */
export const nextGapMs = (random: () => number): number => GAP_MIN_MS + random() * (GAP_MAX_MS - GAP_MIN_MS);
