import { trackClock } from "./media";
import type { Pomodoro, PomodoroBlock } from "./types";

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

/**
 * What to say when a block has just ended: which one it was (counted among all the blocks, as
 * the Pomodoro screens count them), what comes next and for how long.
 * Null when no block has just ended.
 */
export function blockDone(pomodoro: Pomodoro): { caption: string; headline: string; length: string; start: string } | null {
  const ended = pomodoro.finished === undefined ? undefined : pomodoro.blocks[pomodoro.finished];
  const next = pomodoro.blocks[pomodoro.current];
  if (!ended || !next || pomodoro.finished === undefined) return null;
  const minutes = Math.round(Number.isFinite(next.minutes) ? Math.max(0, next.minutes) : 0);
  return {
    caption: `${ended.kind === "work" ? "Work block" : "Break"} ${pomodoro.finished + 1} of ${pomodoro.blocks.length} done`,
    headline: next.kind === "break" ? "Break time" : "Back to work",
    length: `${minutes} ${minutes === 1 ? "minute" : "minutes"}`,
    start: next.kind === "break" ? "Start break" : "Start work",
  };
}
