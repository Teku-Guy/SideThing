import { trackClock } from "./media";
import { known, listOf, placesOf, textOf } from "./odd";
import type { Phase, Pomodoro, PomodoroBlock, PomodoroTimer } from "./types";
import { blockLengthText, BREAK, NO_TIMER, PAUSED, READY, RUNNING, SESSION_DONE, UNKNOWN, WORK } from "./words";

/* ---------- The two lengths ---------- */

/** What a length can be set to, in minutes, and how far one step of the dial or one tap goes. */
export const LIMITS: Readonly<Record<Phase, { min: number; max: number; step: number }>> = {
  work: { min: 5, max: 180, step: 5 },
  break: { min: 1, max: 60, step: 1 },
};
/** What the lengths are until the person sets them, in minutes. */
export const DEFAULT_MINUTES: Readonly<Record<Phase, number>> = { work: 25, break: 5 };
/** The longest a phase can be at all, in minutes: a day, as in the core's config. Longer than the dial can set. */
export const LONGEST_BLOCK_MIN = 1440;

/** One step of the dial, in minutes: 5 for work, 1 for a break. */
export const stepOf = (which: Phase): number => LIMITS[which].step;

/** The nearest length that can be set. What is not a number gives the length a new device starts with. */
export function clampLength(which: Phase, minutes: number): number {
  if (typeof minutes !== "number" || Number.isNaN(minutes)) return DEFAULT_MINUTES[which];
  const { min, max, step } = LIMITS[which];
  return Math.max(min, Math.min(max, Math.round(Math.max(min, Math.min(max, minutes)) / step) * step));
}

type Lengths = Pick<PomodoroTimer, "workMin" | "breakMin">;

/** How long a phase is, in whole minutes. Left out, `which` is the phase that counts down. 0 when it is not known. */
export function phaseMinutes(pomodoro: Lengths & Pick<PomodoroTimer, "phase">, which: Phase = pomodoro.phase): number {
  return Math.round(known(which === "break" ? pomodoro.breakMin : pomodoro.workMin) ?? 0);
}

/** How long a phase is, in words: "25 min", "1 h 30 min". "–" when it is not known. */
export function phaseLengthText(pomodoro: Lengths & Pick<PomodoroTimer, "phase">, which: Phase = pomodoro.phase): string {
  return blockLengthText(phaseMinutes(pomodoro, which));
}

/** One of the two lengths on the setup screen, with all that a look needs to draw it. */
export interface LengthStop {
  which: Phase;
  /** Its place for the dial, to hold against `focus.index`: 0 for work, 1 for the break. Start is 2. */
  index: number;
  /** "Work" or "Break". */
  name: string;
  /** For the button's aria-label: "Work length". */
  label: string;
  /** "25 min". */
  value: string;
  /** The figure alone, for a look that sets it large: 25. */
  minutes: number;
  /** The highlight is on it. */
  focused: boolean;
  /** It is open: the dial changes it, and the minus and the plus show. */
  open: boolean;
  /** False at that end of the range: switch the button off. */
  canLess: boolean;
  canMore: boolean;
  /** Minutes one step changes it by. */
  step: number;
}

/** The two lengths of the setup screen in the order of the dial: work, then the break. Start comes after them, at index 2. */
export function lengthStops(pomodoro: PomodoroTimer, focus?: { index: number | null; setting?: Phase | boolean }): [LengthStop, LengthStop] {
  const stop = (which: Phase, index: number): LengthStop => {
    const minutes = phaseMinutes(pomodoro, which);
    const { min, max, step } = LIMITS[which];
    const name = phaseName(which);
    return {
      which, index, name, label: `${name} length`, value: phaseLengthText(pomodoro, which), minutes, step,
      focused: focus?.index === index, open: focus?.setting === which, canLess: minutes > min, canMore: minutes < max,
    };
  };
  return [stop("work", 0), stop("break", 1)];
}

/* ---------- The session ---------- */

/** "Work" or "Break". */
export const phaseName = (phase: Phase): string => (phase === "break" ? BREAK : WORK);

/** True while there is a session, running or paused. */
export const inSession = ({ state }: Pick<PomodoroTimer, "state">): boolean => state === "running" || state === "paused";

/** "Round 3". */
export const roundLine = ({ round }: Pick<PomodoroTimer, "round">): string => `Round ${Math.max(1, Math.floor(known(round) ?? 1))}`;

/** What the timer is, on one line: "Work · Round 3", before a session "25 min work · 5 min break", after it "Session done". */
export function timerCaption(pomodoro: PomodoroTimer): string {
  if (pomodoro.state === "summary") return SESSION_DONE;
  if (pomodoro.state === "setup") return `${phaseLengthText(pomodoro, "work")} work · ${phaseLengthText(pomodoro, "break")} break`;
  return `${phaseName(pomodoro.phase)} · ${roundLine(pomodoro)}`;
}

/**
 * What the timer is doing: "Ends 3:10 PM" while it runs ("Running" when nobody knows when it ends),
 * "Paused", "Ready" before a session and "Session done" after it. An end time is never written
 * while the timer stands still, because it would be wrong. Never "", so draw it at a fixed height.
 */
export function statusLine(pomodoro: Pick<PomodoroTimer, "state" | "endsAt">): string {
  switch (pomodoro.state) {
    case "running": {
      const ends = textOf(pomodoro.endsAt);
      return ends ? `Ends ${ends}` : RUNNING;
    }
    case "paused":
      return PAUSED;
    case "summary":
      return SESSION_DONE;
    default:
      return READY;
  }
}

/** What the main button does: "Start" before a session, then "Pause" or "Resume". */
export function primaryLabel({ state }: Pick<PomodoroTimer, "state">): "Pause" | "Resume" | "Start" {
  return state === "running" ? "Pause" : state === "paused" ? "Resume" : "Start";
}

/** What comes after this phase: "Next: Break · 5 min". Without the length when that is not known, and "" outside a session. */
export function nextLine(pomodoro: PomodoroTimer): string {
  if (!inSession(pomodoro)) return "";
  const next = otherPhase(pomodoro.phase);
  const length = phaseLengthText(pomodoro, next);
  return `Next: ${phaseName(next)}${length === UNKNOWN ? "" : ` · ${length}`}`;
}

export const otherPhase = (phase: Phase): Phase => (phase === "work" ? "break" : "work");

/** How far through a stretch of time we are, 0 to 1. 0 when either time makes no sense. */
export function elapsedShare(totalSec: number, leftSec: number): number {
  const makesSense = Number.isFinite(totalSec) && totalSec > 0 && Number.isFinite(leftSec);
  return makesSense ? Math.max(0, Math.min(1, (totalSec - leftSec) / totalSec)) : 0;
}

/** How much of the phase has gone by, 0 to 1. 0 outside a session, and when its length is not known. */
export function spentShare(pomodoro: PomodoroTimer): number {
  return inSession(pomodoro) ? elapsedShare(phaseMinutes(pomodoro) * 60, pomodoro.leftSec) : 0;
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

/* ---------- What shows over the screens ---------- */

/** What the timer has to say over whatever is up: the Stop question, the summary, or a phase that has just begun. */
export type TimerNotice = "stop" | "summary" | "turn";

/** Which of them is up. The question comes before a changeover: it needs an answer, and the changeover does not. */
export function timerNotice(pomodoro: Pick<PomodoroTimer, "state" | "confirmStop" | "turned">): TimerNotice | null {
  if (pomodoro.state === "summary") return "summary";
  if (pomodoro.confirmStop) return "stop";
  return pomodoro.turned ? "turn" : null;
}

/** The words of a changeover. */
export interface TurnedWords {
  /** What ended, or what begins: "Round 3 done" when the break starts, "Round 4" when work does. */
  caption: string;
  /** "Break time", "Back to work". */
  headline: string;
  /** How long the new phase is: "5 min". "" when that is not known. */
  length: string;
  /** Both on one line: "Break time · 5 min". */
  line: string;
}

/** What to say when a phase has just begun by itself, or null when none has. */
export function turnedWords(pomodoro: PomodoroTimer): TurnedWords | null {
  const { turned } = pomodoro;
  if (!turned) return null;
  const onBreak = turned.to === "break";
  const headline = onBreak ? "Break time" : "Back to work";
  const text = phaseLengthText(pomodoro, turned.to);
  const length = text === UNKNOWN ? "" : text;
  return { caption: `${roundLine(turned)}${onBreak ? " done" : ""}`, headline, length, line: [headline, length].filter(Boolean).join(" · ") };
}

/** Time spent on work, in whole minutes: "1 h 15 min focused". "" under a minute. */
function focusedText(focusedSec: number): string {
  const minutes = Math.floor((known(focusedSec) ?? 0) / 60);
  return minutes > 0 ? `${blockLengthText(minutes)} focused` : "";
}

/** The words of the Stop question. `line` says what the session has come to: "Round 3 · 1 h 15 min focused". */
export function stopQuestion(pomodoro: PomodoroTimer): { title: string; line: string; stop: string; keep: string } {
  return {
    title: "Stop the session?",
    line: [roundLine(pomodoro), focusedText(pomodoro.focusedSec)].filter(Boolean).join(" · "),
    stop: "Stop",
    keep: "Keep going",
  };
}

/** What the session came to: "3 rounds · 1 h 15 min focused", "12 min focused" when no round counted. "" without a summary. */
export function summaryLine({ summary }: Pick<PomodoroTimer, "summary">): string {
  if (!summary) return "";
  return [summary.rounds > 0 && counted(summary.rounds, "round"), focusedText(summary.focusedSec)].filter(Boolean).join(" · ");
}

/* ---------- For the looks that still draw a list of blocks. All of it goes once they are rebuilt ---------- */

/** The timer with the old fields worked out from it. The one place that makes them. */
export function asPomodoro(timer: PomodoroTimer): Pomodoro {
  return {
    ...timer,
    blocks: [{ kind: "work", minutes: timer.workMin }, { kind: "break", minutes: timer.breakMin }],
    current: timer.phase === "break" ? 1 : 0,
    running: timer.state === "running",
  };
}

/** @deprecated `LIMITS.work`. */
export const STEP_MIN = LIMITS.work.step;
/** @deprecated `LIMITS.work`. */
export const MIN_BLOCK_MIN = LIMITS.work.min;
/** @deprecated `LIMITS.work`. */
export const MAX_BLOCK_MIN = LIMITS.work.max;

/** @deprecated `state === "setup"`. */
export const isReady = ({ state }: Pick<Pomodoro, "state">): boolean => state === "setup";
/** @deprecated There is always a timer. */
export const hasTimer = (pomodoro: Pick<Pomodoro, "blocks">): boolean => listOf(pomodoro.blocks).length > 0;
/** @deprecated There is always a timer. */
export const noTimerWords = { title: NO_TIMER, line: "Your blocks will show here" } as const;
/** @deprecated `timerCaption`. */
export const blockCaption = timerCaption;
/** @deprecated `phase`. */
export const currentIndex = ({ current }: Pick<Pomodoro, "blocks" | "current">): number => current;
/** @deprecated `phaseName`. */
export const blockName = (block: Pick<PomodoroBlock, "kind">): string => phaseName(block.kind);
/** @deprecated `phaseMinutes`. */
export const blockMinutes = (block: Pick<PomodoroBlock, "minutes">): number => Math.round(known(block.minutes) ?? 0);
/** @deprecated `phaseLengthText`. */
export const blockLength = (block: Pick<PomodoroBlock, "minutes">): string => blockLengthText(blockMinutes(block));

/** @deprecated A session has no end of its own. */
export const sessionOver = (_pomodoro: Pomodoro): boolean => false;

/** @deprecated There is no session of a fixed length. */
export function sessionLength(blocks: PomodoroBlock[]): string {
  return blocks.every((block) => blockMinutes(block) > 0) ? blockLengthText(blocks.reduce((sum, block) => sum + blockMinutes(block), 0)) : UNKNOWN;
}

/** @deprecated There is no list. */
export function blockWindow(pomodoro: Pick<Pomodoro, "blocks" | "current">, rows: number): { blocks: PomodoroBlock[]; first: number; before: number; after: number } {
  const all = listOf(pomodoro.blocks);
  const room = Math.max(1, placesOf(rows));
  const first = Math.max(0, Math.min(currentIndex(pomodoro) - (room > 1 ? 1 : 0), all.length - room));
  const blocks = all.slice(first, first + room);
  return { blocks, first, before: first, after: all.length - first - blocks.length };
}

/** @deprecated `spentShare`. */
export function blockFill(pomodoro: Pomodoro, index: number): number {
  return index === pomodoro.current ? spentShare(pomodoro) : index < pomodoro.current ? 1 : 0;
}
