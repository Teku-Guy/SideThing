/**
 * Whether a finger's path across the screen was a swipe, and which way. A swipe is quick, goes
 * mostly sideways, and travels far enough that it cannot be a tap that slipped. Distances are in
 * the screen's own pixels as they arrive (the stage may be drawn scaled, so the caller passes
 * the scale and the limits are in 800x480 units).
 */
/** The least a finger must travel sideways (guess: not yet tried with a finger on the device). */
export const SWIPE_MIN_PX = 70;
/** The longest it may take, from down to up (guess, as above). */
export const SWIPE_MAX_MS = 700;
/** How many times farther sideways than up or down it must go. */
export const SWIPE_SIDEWAYS = 2;

export interface Stroke {
  dx: number;
  dy: number;
  ms: number;
}

/** "left" when the finger moved left (so the next screen comes in), "right" for the one before, or null. */
export function swipeOf(stroke: Stroke, scale = 1): "left" | "right" | null {
  const dx = stroke.dx / (scale > 0 ? scale : 1);
  const dy = stroke.dy / (scale > 0 ? scale : 1);
  if (![dx, dy, stroke.ms].every(Number.isFinite)) return null;
  if (stroke.ms > SWIPE_MAX_MS || Math.abs(dx) < SWIPE_MIN_PX) return null;
  if (Math.abs(dx) < Math.abs(dy) * SWIPE_SIDEWAYS) return null;
  return dx < 0 ? "left" : "right";
}

/** Where a sideways stroke means something else, such as moving along the track, or nothing: Settings. */
export const NO_SWIPE = "[data-no-swipe], [data-settings], input, textarea, select";

/** Whether a stroke that begins on this element may be a swipe. Not on anything inside `NO_SWIPE`. */
export function maySwipeFrom(target: { closest?(selector: string): unknown } | null): boolean {
  return !target?.closest?.(NO_SWIPE);
}

/** The screen a swipe leads to: left goes on to the next, right back to the one before, round and round. */
export function swipeTo<T>(screens: readonly T[], current: T, way: "left" | "right"): T {
  const at = screens.indexOf(current);
  if (at < 0 || screens.length === 0) return current;
  const next = (at + (way === "left" ? 1 : -1) + screens.length) % screens.length;
  return screens[next] ?? current;
}
