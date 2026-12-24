/**
 * What the other helpers in this folder do with input that should not happen. The looks have no
 * need of these: they call `stats.ts`, `pomodoro.ts`, `deck.ts` and `media.ts`.
 */

/**
 * A reading that can be believed, no higher than `max`. Missing, not a number, endless or
 * negative reads as undefined, so the caller has to say what it shows for "not known".
 * A `max` that is itself not known, or 0, does not limit anything.
 */
export function known(value: number | undefined, max?: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return max !== undefined && Number.isFinite(max) && max > 0 ? Math.min(value, max) : value;
}

/** The list, or an empty one when the data has something else in its place. */
export function listOf<T>(value: readonly T[] | undefined): readonly T[] {
  return Array.isArray(value) ? value : [];
}

/** The text without spaces around it, or "" when the data has something else in its place. */
export function textOf(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/** How many places there are: a whole number from 0 up. Not a number or negative is 0. */
export function placesOf(max: number): number {
  return max > 0 ? Math.floor(max) : 0;
}
