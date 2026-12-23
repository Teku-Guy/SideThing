import { trackClock } from "../data/media";
import type { PomodoroBlock } from "../data/types";

/**
 * The big time left on a block, as the Pomodoro screen writes it: "37:42".
 * A block's time reads exactly like a track position, so this is the shared clock.
 */
export function timeLeft(sec: number): string {
  return trackClock(sec);
}

/** How far through the running block we are, 0 to 1, for the bar under the time. */
export function elapsedShare(totalSec: number, leftSec: number): number {
  const known = Number.isFinite(totalSec) && totalSec > 0 && Number.isFinite(leftSec);
  return known ? Math.max(0, Math.min(1, (totalSec - leftSec) / totalSec)) : 0;
}

/** All the blocks added up, as one readable length: "1 h 50 min", "50 min", "2 h". */
export function sessionLength(blocks: PomodoroBlock[]): string {
  const minutes = Math.round(blocks.reduce((sum, block) => sum + (Number.isFinite(block.minutes) ? Math.max(0, block.minutes) : 0), 0));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
}
