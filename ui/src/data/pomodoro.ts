import { trackClock } from "./media";
import { known, textOf } from "./odd";
import type { Phase, PomodoroTimer } from "./types";
import { blockLengthText, BREAK, CLASSIC, NO_LIMIT, COUNTDOWN, COUNTS_UP, LONG_FOCUS, OFF, PAUSED, READY, REPEATS, RUNNING, RUNS_ONCE, SESSION_DONE, SHORT, STOPPED, STOPWATCH, TIME_UP, UNKNOWN, WORK } from "./words";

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
  /** False at that end of the range: switch the button off. One step below the shortest is another timer: no break, or a stopwatch. */
  canLess: boolean;
  canMore: boolean;
  /** Minutes one step changes it by. */
  step: number;
}

/** The two lengths of the setup screen in the order of the dial: work, then the break. Start comes after them, at index 2. */
export function lengthStops(pomodoro: PomodoroTimer, focus?: { index: number | null; setting?: Phase }): [LengthStop, LengthStop] {
  const { kind } = pomodoro;
  const stop = (which: Phase, index: number): LengthStop => {
    const { min, max, step } = LIMITS[which];
    const name = phaseName(which);
    // Below its shortest a length is something else: the break is off, or work counts up. A stopwatch has no break at all.
    const below = which === "work" ? kind === "stopwatch" : kind === "countdown";
    const none = which === "break" && kind === "stopwatch";
    const minutes = below || none ? min : phaseMinutes(pomodoro, which);
    const value = none ? UNKNOWN : below ? (which === "work" ? NO_LIMIT : OFF) : phaseLengthText(pomodoro, which);
    return {
      which, index, name, label: `${name} length`, value, minutes, step,
      focused: focus?.index === index, open: focus?.setting === which, canLess: !below && !none, canMore: !none && (below || minutes < max),
    };
  };
  return [stop("work", 0), stop("break", 1)];
}

/* ---------- The presets ---------- */

export type PresetId = "classic" | "long" | "short";

/** Two lengths to set at once, in minutes. Both must be lengths that can be set, or no timer would ever match them. */
export interface Preset {
  id: PresetId;
  name: string;
  workMin: number;
  breakMin: number;
}

/** The presets on the setup screen, in the order of the dial. They are fixed: a person cannot save their own. */
export const PRESETS: readonly Preset[] = [
  { id: "classic", name: CLASSIC, workMin: 25, breakMin: 5 },
  { id: "long", name: LONG_FOCUS, workMin: 50, breakMin: 10 },
  { id: "short", name: SHORT, workMin: 15, breakMin: 3 },
];

/** One of the presets, with all that a look needs to draw it. */
export interface PresetStop {
  /** For `actions.usePreset(id)`. */
  id: PresetId;
  /** "Classic". */
  name: string;
  /** "25 / 5". */
  label: string;
  /** For the button's aria-label: "Classic, 25 minutes work, 5 minutes break". */
  spoken: string;
  /** The timer has just these two lengths, however they were set. For aria-pressed. */
  active: boolean;
  /** The highlight is on it. */
  focused: boolean;
}

/** The presets of the setup screen in the order of the dial. Work, the break and Start come after them. */
export function presetStops(pomodoro: PomodoroTimer, focus?: { preset?: number }): PresetStop[] {
  return PRESETS.map(({ id, name, workMin, breakMin }, at) => ({
    id, name, label: `${workMin} / ${breakMin}`,
    spoken: `${name}, ${counted(workMin, "minute")} work, ${counted(breakMin, "minute")} break`,
    active: !pomodoro.kind && phaseMinutes(pomodoro, "work") === workMin && phaseMinutes(pomodoro, "break") === breakMin,
    focused: focus?.preset === at,
  }));
}

/* ---------- The session ---------- */

/** "Work" or "Break". */
export const phaseName = (phase: Phase): string => (phase === "break" ? BREAK : WORK);

/** True while there is a session, running or paused. */
export const inSession = ({ state }: Pick<PomodoroTimer, "state">): boolean => state === "running" || state === "paused";

/** What runs, in a word: "Work" or "Break", "Timer" for a countdown, "Stopwatch". */
export const sessionName = ({ kind, phase }: Pick<PomodoroTimer, "kind" | "phase">): string => (kind === "countdown" ? COUNTDOWN : kind === "stopwatch" ? STOPWATCH : phaseName(phase));

/** "Round 3". Of a countdown its length, "25 min", and of a stopwatch nothing: neither has rounds. */
export function roundLine(pomodoro: Pick<PomodoroTimer, "round"> & Partial<Pick<PomodoroTimer, "kind" | "workMin" | "breakMin" | "phase">>): string {
  if (pomodoro.kind === "stopwatch") return "";
  if (pomodoro.kind === "countdown") return blockLengthText(Math.round(known(pomodoro.workMin) ?? 0));
  return `Round ${Math.max(1, Math.floor(known(pomodoro.round) ?? 1))}`;
}

/** What the second button of a session does: "Skip" to the next phase, or "Restart" for a countdown and a stopwatch, which have none. */
export const skipLabel = ({ kind }: Pick<PomodoroTimer, "kind">): "Skip" | "Restart" => (kind ? "Restart" : "Skip");

/** What the timer is, on one line: "Work · Round 3", before a session "25 min work · 5 min break", after it "Session done". */
export function timerCaption(pomodoro: PomodoroTimer): string {
  if (pomodoro.state === "summary") return doneWord(pomodoro);
  if (pomodoro.state === "setup") {
    if (pomodoro.kind === "stopwatch") return STOPWATCH;
    if (pomodoro.kind === "countdown") return `${phaseLengthText(pomodoro, "work")} ${COUNTDOWN.toLowerCase()}`;
    return `${phaseLengthText(pomodoro, "work")} work · ${phaseLengthText(pomodoro, "break")} break`;
  }
  return [sessionName(pomodoro), roundLine(pomodoro)].filter(Boolean).join(" · ");
}

/**
 * What the timer is doing: "Ends 3:10 PM" while it runs ("Running" when nobody knows when it ends),
 * "Paused", "Ready" before a session and "Session done" after it. An end time is never written
 * while the timer stands still, because it would be wrong. Never "", so draw it at a fixed height.
 */
export function statusLine(pomodoro: Pick<PomodoroTimer, "state" | "endsAt"> & Partial<Pick<PomodoroTimer, "summary">>): string {
  switch (pomodoro.state) {
    case "running": {
      const ends = textOf(pomodoro.endsAt);
      return ends ? `Ends ${ends}` : RUNNING;
    }
    case "paused":
      return PAUSED;
    case "summary":
      return doneWord(pomodoro);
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
  if (pomodoro.kind) return pomodoro.kind === "countdown" ? RUNS_ONCE : COUNTS_UP;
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
  if (!inSession(pomodoro)) return 0;
  // A stopwatch has no end to be part of the way to: its bar goes round once a minute.
  if (pomodoro.kind === "stopwatch") return ((known(pomodoro.leftSec) ?? 0) % 60) / 60;
  return elapsedShare(phaseMinutes(pomodoro) * 60, pomodoro.leftSec);
}

/** What stands over a summary: "Session done", "Time's up" after a countdown, "Stopped" after a stopwatch. */
export function doneWord({ summary }: Partial<Pick<PomodoroTimer, "summary">>): string {
  return summary?.ended ? (summary.ended.what === "timeUp" ? TIME_UP : STOPPED) : SESSION_DONE;
}

/** What a stopwatch counted: "0:42", "12:34", "1:02:03". */
function countedTime(seconds: number): string {
  const sec = Math.max(0, Math.floor(known(seconds) ?? 0));
  const [hours, rest] = [Math.floor(sec / 3600), sec % 3600];
  return hours > 0 ? `${hours}:${trackClock(rest).padStart(5, "0")}` : trackClock(rest);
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
  if (pomodoro.kind) return { title: "Stop the timer?", line: bigTime(pomodoro.leftSec).spoken, stop: "Stop", keep: "Keep going" };
  return {
    title: "Stop the session?",
    line: [roundLine(pomodoro), focusedText(pomodoro.focusedSec)].filter(Boolean).join(" · "),
    stop: "Stop",
    keep: "Keep going",
  };
}

/** One stretch of the tally: "50 min · 2 rounds", "1 h 15 min", "1 round". "" when nothing was done in it. */
function workText(minutes: number, rounds: number): string {
  const [min, done] = [Math.floor(known(minutes) ?? 0), Math.floor(known(rounds) ?? 0)];
  return [min > 0 && blockLengthText(min), done > 0 && counted(done, "round")].filter(Boolean).join(" · ");
}

/** What was worked today: "Today 50 min · 2 rounds". "" when nothing was, or nobody keeps count. */
export function todayLine({ tally }: Pick<PomodoroTimer, "tally">): string {
  const text = tally ? workText(tally.todayMin, tally.todayRounds) : "";
  return text ? `Today ${text}` : "";
}

/** What was worked in the seven days that end today: "7 days 6 h 10 min · 15 rounds". "" when nothing was. */
export function weekLine({ tally }: Pick<PomodoroTimer, "tally">): string {
  const text = tally ? workText(tally.weekMin, tally.weekRounds) : "";
  return text ? `7 days ${text}` : "";
}

/** The line under Start, before a session: what was worked today, or else that the timer repeats until it is stopped. */
export function setupLine(pomodoro: Pick<PomodoroTimer, "tally" | "kind">): string {
  if (pomodoro.kind) return pomodoro.kind === "countdown" ? RUNS_ONCE : COUNTS_UP;
  return todayLine(pomodoro) || REPEATS;
}

/** What the session came to: "3 rounds · 1 h 15 min focused", "12 min focused" when no round counted. "" without a summary. */
export function summaryLine({ summary }: Pick<PomodoroTimer, "summary">): string {
  if (!summary) return "";
  // A countdown says how long it was, and a stopwatch what it counted, to the second.
  if (summary.ended) return summary.ended.what === "timeUp" ? blockLengthText(Math.round(summary.ended.sec / 60)) : countedTime(summary.ended.sec);
  return [summary.rounds > 0 && counted(summary.rounds, "round"), focusedText(summary.focusedSec)].filter(Boolean).join(" · ");
}
