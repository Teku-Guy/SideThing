import { trackClock } from "./media";
import { known, listOf, placesOf, textOf } from "./odd";
import type { Pomodoro, PomodoroBlock } from "./types";
import { blockLengthText, BREAK, NO_TIMER, PAUSED, READY, RUNNING, SESSION_DONE, UNKNOWN, WORK } from "./words";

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

/** All the blocks added up, as one readable length: "1 h 50 min", "50 min", "2 h". "–" when the length of any of them is not known. */
export function sessionLength(blocks: PomodoroBlock[]): string {
  if (blocks.length === 0) return "0 min";
  return blocks.every(hasLength) ? blockLengthText(blocks.reduce((sum, block) => sum + block.minutes, 0)) : UNKNOWN;
}

/** What a block is called: "Work" or "Break". A kind it does not know is "Work". */
export function blockName(block: Pick<PomodoroBlock, "kind">): string {
  return block.kind === "break" ? BREAK : WORK;
}

/** A block's length in whole minutes, for sharing a row out. One that is not known is 0. */
export function blockMinutes(block: Pick<PomodoroBlock, "minutes">): number {
  return Math.round(known(block.minutes) ?? 0);
}

/** True when a block's length is known. */
export function hasLength(block: Pick<PomodoroBlock, "minutes">): boolean {
  return blockMinutes(block) > 0;
}

/** A block's length in words: "50 min", "1 h 30 min". One that is not known is "–". */
export function blockLength(block: Pick<PomodoroBlock, "minutes">): string {
  return blockLengthText(blockMinutes(block));
}

/** False when there are no blocks. Then draw `noTimerWords` in place of the time and the list. */
export function hasTimer(pomodoro: Pick<Pomodoro, "blocks">): boolean {
  return listOf(pomodoro.blocks).length > 0;
}

/** What every look says when there are no blocks: a title, and a quiet line under it. */
export const noTimerWords = { title: NO_TIMER, line: "Your blocks will show here" } as const;

/**
 * The place of the current block, counted from 0. A place that is missing or not a whole number is
 * the first block, one past the end is the last, and with no blocks it is -1.
 */
export function currentIndex(pomodoro: Pick<Pomodoro, "blocks" | "current">): number {
  const last = listOf(pomodoro.blocks).length - 1;
  const asked = Number.isInteger(pomodoro.current) ? pomodoro.current : 0;
  return Math.min(Math.max(0, asked), last);
}

/** One step of the dial changes a block's length by this many minutes. */
export const STEP_MIN = 5;
/** The shortest a block can be set to, in minutes. */
export const MIN_BLOCK_MIN = 5;
/** The longest a block can be set to, in minutes. */
export const MAX_BLOCK_MIN = 180;
/** The longest a block can be at all, in minutes: a day, as in the core's config. Longer than the dial can set. */
export const LONGEST_BLOCK_MIN = 1440;

/** The nearest length a block can be set to: a multiple of 5 from 5 to 180. NaN is 25. */
export function clampMinutes(minutes: number): number {
  if (Number.isNaN(minutes)) return 25;
  const inRange = Math.max(MIN_BLOCK_MIN, Math.min(MAX_BLOCK_MIN, minutes));
  return Math.round(inRange / STEP_MIN) * STEP_MIN;
}

/**
 * True when the current block has not begun: the timer stands still, no block has just ended, and
 * all of the block's time is left (within a second). In this state the dial sets its length. A block
 * whose length is not known is never ready, because nobody can tell.
 */
export function isReady(pomodoro: Pick<Pomodoro, "blocks" | "current" | "leftSec" | "running" | "finished">): boolean {
  const block = listOf(pomodoro.blocks)[currentIndex(pomodoro)];
  if (!block || !hasLength(block) || pomodoro.running || pomodoro.finished !== undefined) return false;
  return Math.abs(pomodoro.leftSec - block.minutes * 60) <= 1;
}

/** How much of the current block has gone by, 0 to 1. With no blocks, or odd times, it is 0. */
export function spentShare(pomodoro: Pick<Pomodoro, "blocks" | "current" | "leftSec">): number {
  const block = listOf(pomodoro.blocks)[currentIndex(pomodoro)];
  return block ? elapsedShare(block.minutes * 60, pomodoro.leftSec) : 0;
}

/** True part way through a block. With a length that is not known, any time left at all counts as part way. */
function isPartWay(pomodoro: Pick<Pomodoro, "blocks" | "current" | "leftSec">): boolean {
  const block = listOf(pomodoro.blocks)[currentIndex(pomodoro)];
  return block !== undefined && !hasLength(block) ? (known(pomodoro.leftSec) ?? 0) > 0 : spentShare(pomodoro) > 0;
}

/** Which block it is: "Work · 1 of 3". With no blocks it is "No timer set". */
export function blockCaption(pomodoro: Pick<Pomodoro, "blocks" | "current">): string {
  const blocks = listOf(pomodoro.blocks);
  const index = currentIndex(pomodoro);
  const block = blocks[index];
  return block ? `${blockName(block)} · ${index + 1} of ${blocks.length}` : NO_TIMER;
}

/**
 * What the timer is doing: "Ends 3:10 PM" while it runs, "Running" while it runs and nobody knows
 * when it ends, "Paused" part way through a block, "Ready" before a block has begun, and "No timer
 * set" with no blocks. An end time is never written while the timer stands still, because it would
 * be wrong. This is never "", so every look always draws this line, at a fixed height: then
 * nothing jumps when the timer starts or stops.
 */
export function statusLine(pomodoro: Pomodoro): string {
  if (!hasTimer(pomodoro)) return NO_TIMER;
  if (!pomodoro.running) return isReady(pomodoro) || !isPartWay(pomodoro) ? READY : PAUSED;
  const ends = textOf(pomodoro.endsAt);
  return ends ? `Ends ${ends}` : RUNNING;
}

/** What the main button does: "Pause" while the timer runs, "Resume" part way through a block, otherwise "Start". */
export function primaryLabel(pomodoro: Pomodoro): "Pause" | "Resume" | "Start" {
  if (!hasTimer(pomodoro)) return "Start";
  if (pomodoro.running) return "Pause";
  return isReady(pomodoro) || !isPartWay(pomodoro) ? "Start" : "Resume";
}

/**
 * The blocks to list when there is room for `rows` of them. The current block is always among
 * them, with the one before it above and the ones to come below, so the list moves on with the
 * session. `first` is the place of the first one listed: number the rows from it, and give
 * `blockFill()` `first` plus the row. `before` and `after` are how many are hidden on each side.
 * An odd `rows` counts as 1, and no blocks give an empty list.
 */
export function blockWindow(
  pomodoro: Pick<Pomodoro, "blocks" | "current">,
  rows: number,
): { blocks: PomodoroBlock[]; first: number; before: number; after: number } {
  const all = listOf(pomodoro.blocks);
  const room = Math.max(1, placesOf(rows));
  const lead = room > 1 ? 1 : 0;
  const first = Math.max(0, Math.min(currentIndex(pomodoro) - lead, all.length - room));
  const blocks = all.slice(first, first + room);
  return { blocks, first, before: first, after: all.length - first - blocks.length };
}

/**
 * How full to draw the block at `index` (its place among all the blocks), 0 to 1: finished ones
 * are full, the current one is as full as it has gone, later ones are empty. When the whole
 * session has just ended they are all full. A place with no block is 0.
 */
export function blockFill(pomodoro: Pomodoro, index: number): number {
  if (!listOf(pomodoro.blocks)[index]) return 0;
  const current = currentIndex(pomodoro);
  if (index < current || sessionOver(pomodoro)) return 1;
  return index === current ? spentShare(pomodoro) : 0;
}

/** "1 minute", "37 minutes". */
const counted = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

/** The longest time `bigTime` can write: 99 hours and 59 minutes. */
const BIG_TIME_MAX = 100 * 3600 - 1;

/**
 * The big time left, never more than five characters wide. Under 100 minutes it is minutes and
 * seconds, "37:42", with no unit. From 100 minutes up it is hours and minutes, "3:00", with the
 * unit "h", to be drawn small beside it so that nobody reads it as three minutes. `text` always has
 * one colon, for a look that draws the colon by itself. `spoken` is for the timer's aria-label.
 * Odd or negative input is "0:00", and anything past 99:59 hours stays there.
 */
export function bigTime(leftSec: number): { text: string; unit: "" | "h"; spoken: string } {
  const sec = Math.min(BIG_TIME_MAX, Math.floor(known(leftSec) ?? 0));
  const inHours = sec >= 100 * 60;
  // Hours and minutes are written as minutes and seconds are, one step up.
  const small = inHours ? Math.floor(sec / 60) : sec;
  const [high, low] = [Math.floor(small / 60), small % 60];
  return {
    text: trackClock(small),
    unit: inHours ? "h" : "",
    spoken: `${counted(high, inHours ? "hour" : "minute")} ${counted(low, inHours ? "minute" : "second")} left`,
  };
}

/** True when the block that has just ended was the last one. False while no block has just ended. */
export function sessionOver(pomodoro: Pick<Pomodoro, "blocks" | "finished">): boolean {
  return hasTimer(pomodoro) && pomodoro.finished === listOf(pomodoro.blocks).length - 1;
}

/** The words of the block-done screen. */
export interface BlockDoneWords {
  /** Which block ended: "Work block 1 of 3 done". */
  caption: string;
  headline: string;
  /** How long the next block is, or how long the whole session was once it is over. "" when that is not known. */
  length: string;
  /** The first button: starts the next block, or the session again. */
  start: string;
  /** The second button: "End session", or "Close" once the session is over. */
  dismiss: string;
  /** True when that was the last block, so nothing comes next. */
  over: boolean;
}

/**
 * What to say when a block has just ended: which one it was (counted among all the blocks, as
 * the Pomodoro screens count them), what comes next and for how long. After the last block nothing
 * comes next: it says "Session done" and how long the session was, with "Start again" and "Close".
 * Null when no block has just ended.
 */
export function blockDone(pomodoro: Pomodoro): BlockDoneWords | null {
  const { finished } = pomodoro;
  const blocks = [...listOf(pomodoro.blocks)];
  const ended = finished === undefined ? undefined : blocks[finished];
  if (finished === undefined || !ended) return null;
  const caption = `${ended.kind === "break" ? BREAK : `${WORK} block`} ${finished + 1} of ${blocks.length} done`;
  if (sessionOver(pomodoro)) {
    return { caption, headline: SESSION_DONE, length: blocks.every(hasLength) ? sessionLength(blocks) : "", start: "Start again", dismiss: "Close", over: true };
  }
  const next = blocks[pomodoro.current];
  if (!next) return null;
  const onBreak = next.kind === "break";
  return {
    caption,
    headline: onBreak ? "Break time" : "Back to work",
    length: hasLength(next) ? counted(blockMinutes(next), "minute") : "",
    start: onBreak ? "Start break" : "Start work",
    dismiss: "End session",
    over: false,
  };
}
