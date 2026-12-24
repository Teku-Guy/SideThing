/**
 * Hold to confirm, as plain sums. A hold starts at a time; it is confirmed once it has lasted
 * HOLD_CONFIRM_MS; letting go before then cancels it. No timers here, so it can be tested.
 */
export const HOLD_CONFIRM_MS = 1500;

export interface Hold {
  /** The tile being held. */
  id: string;
  /** When the hold began, in milliseconds. */
  since: number;
}

/** How far through the hold we are, 0 to 1. */
export function holdProgress(hold: Hold | null, now: number, ms: number = HOLD_CONFIRM_MS): number {
  if (!hold || !(ms > 0) || !Number.isFinite(now)) return 0;
  return Math.max(0, Math.min(1, (now - hold.since) / ms));
}

/** True once the hold has lasted long enough to run the tile. */
export function holdConfirmed(hold: Hold | null, now: number, ms: number = HOLD_CONFIRM_MS): boolean {
  return holdProgress(hold, now, ms) >= 1;
}
