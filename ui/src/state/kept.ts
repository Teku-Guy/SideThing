import { inSession, LONGEST_BLOCK_MIN } from "../data/pomodoro";
import type { ClockReading, FocusTally, Phase, PomodoroTimer } from "../data/types";
import { passTime } from "./timer";

/**
 * What the stand-in keeps in the browser besides the settings and the two lengths: the session that
 * runs, so that a page which loads again goes on with it, and how much was worked on each of the last
 * days. Pure functions over the saved text, with the time handed in; the hook reads and writes.
 *
 * The device's own clock is years off, but it only counts on, so the time between a save and a load
 * can be measured with it as long as the device was not switched off in between. After that the
 * clock begins again somewhere else, and the time away is not known.
 */

export const SESSION_KEY = "sidething.session";
export const TALLY_KEY = "sidething.focus";

/** A session is saved again at least this often while it runs. What is saved is right for the moment it was saved at. */
export const KEEP_EVERY_SEC = 15;
/** A page away for longer than this does not go on by itself: nobody was working. */
export const AWAY_MAX_MS = 12 * 3600 * 1000;

const MAX_SEC = LONGEST_BLOCK_MIN * 60;
/** Further than any real figure, and well inside what a number holds exactly. */
const MAX_AMOUNT = 1e9;
const count = (value: unknown, max = MAX_AMOUNT): number | undefined => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max ? value : undefined);

/** The text to save for a timer at the device's time `at`, or null when there is no session to keep. */
export function sessionText(timer: PomodoroTimer, at: number): string | null {
  if (!inSession(timer)) return null;
  const { kind, workMin, breakMin, state, phase, round, leftSec, roundsDone, focusedSec, ranSec } = timer;
  return JSON.stringify({ at, timer: { ...(kind && { kind }), workMin, breakMin, state, phase, round, leftSec, roundsDone, focusedSec, ranSec } });
}

/** When a saved session is due to be saved again: this changes with every pause, phase and round, and every `KEEP_EVERY_SEC` of running. */
export const sessionMark = (timer: PomodoroTimer): string =>
  inSession(timer) ? [timer.state, timer.phase, timer.round, timer.workMin, timer.breakMin, Math.floor(timer.ranSec / KEEP_EVERY_SEC)].join(" ") : "";

export interface Restored {
  /** The session as it stands now. */
  timer: PomodoroTimer;
  /** What it had come to when it was saved, so that the time away is added to the tally once and no more. */
  was: { focusedSec: number; roundsDone: number };
}

/**
 * The session that was saved, as it stands at the device's time `now`. One that ran goes on as if the
 * page had never been away: the time in between has passed, phases and all. When that time cannot be
 * told (the device's clock went back, or it was away for over `AWAY_MAX_MS`) it is paused where it was
 * saved, and the person goes on. Null when nothing usable was saved.
 */
export function restoredSession(saved: string | null, now: number): Restored | null {
  let stored: { at?: unknown; timer?: Record<string, unknown> };
  try {
    stored = Object(saved ? JSON.parse(saved) : {}) as typeof stored;
  } catch {
    return null;
  }
  const from = stored.timer;
  if (typeof from !== "object" || from === null) return null;
  const [workMin, breakMin] = [count(from.workMin, LONGEST_BLOCK_MIN), count(from.breakMin, LONGEST_BLOCK_MIN)];
  const [round, leftSec, roundsDone] = [count(from.round), count(from.leftSec, MAX_SEC), count(from.roundsDone)];
  const [focusedSec, ranSec, at] = [count(from.focusedSec), count(from.ranSec), count(stored.at, Number.MAX_SAFE_INTEGER)];
  const phase: Phase | undefined = from.phase === "work" || from.phase === "break" ? from.phase : undefined;
  const running = from.state === "running";
  if (!running && from.state !== "paused") return null;
  if (!workMin || !breakMin || !round || leftSec === undefined || roundsDone === undefined || focusedSec === undefined || ranSec === undefined || !phase) return null;
  const kind = from.kind === "countdown" || from.kind === "stopwatch" ? from.kind : undefined;
  const kept: PomodoroTimer = { ...(kind && { kind }), workMin, breakMin, state: running ? "running" : "paused", phase, round: Math.floor(round), leftSec, roundsDone: Math.floor(roundsDone), focusedSec, ranSec, endsAt: "" };
  const was = { focusedSec, roundsDone: kept.roundsDone };
  if (!running) return { timer: kept, was };
  const away = at === undefined ? -1 : now - at;
  if (!(away >= 0) || away > AWAY_MAX_MS) return { timer: { ...kept, state: "paused" }, was };
  return { timer: passTime(kept, away / 1000), was };
}

/* ---------- The tally ---------- */

/** How many days are kept. The tally shows seven. */
export const DAYS_KEPT = 14;
const WEEK = 7;

interface DayWork {
  rounds: number;
  sec: number;
}

/** Work by day. `pending` is work done while nobody knew the day, added to the day that is known next. */
export interface Kept {
  days: Readonly<Record<string, DayWork>>;
  pending: DayWork;
}

export const NOTHING_KEPT: Kept = { days: {}, pending: { rounds: 0, sec: 0 } };

/** The day at a reading, counted in whole local days since 1970. Undefined when the time of day is not known. */
export function dayOf(clock: ClockReading | undefined): number | undefined {
  if (!clock || !Number.isFinite(clock.epochMs) || !Number.isFinite(clock.utcOffsetMin)) return undefined;
  return Math.floor((clock.epochMs + clock.utcOffsetMin * 60_000) / 86_400_000);
}

const dayWork = (value: unknown): DayWork => {
  const from = Object(value) as Record<string, unknown>;
  return { rounds: Math.floor(count(from.rounds) ?? 0), sec: count(from.sec) ?? 0 };
};

/** The tally as it was saved. What cannot be read counts as nothing. */
export function readTally(saved: string | null): Kept {
  let stored: { days?: unknown; pending?: unknown };
  try {
    stored = Object(saved ? JSON.parse(saved) : {}) as typeof stored;
  } catch {
    return NOTHING_KEPT;
  }
  const days: Record<string, DayWork> = {};
  for (const [day, work] of Object.entries(Object(stored.days) as object)) if (/^\d{1,7}$/.test(day)) days[day] = dayWork(work);
  return { days, pending: dayWork(stored.pending) };
}

export const tallyText = (kept: Kept): string => JSON.stringify(kept);

/**
 * So many seconds of work and so many rounds more, on the day `day`. With no day they wait in
 * `pending`. With one, what waited is added to it as well, and days older than `DAYS_KEPT` go.
 */
export function worked(kept: Kept, day: number | undefined, rounds: number, sec: number): Kept {
  const more = { rounds: Math.max(0, Math.floor(rounds) || 0), sec: Math.max(0, Number.isFinite(sec) ? sec : 0) };
  if (more.rounds === 0 && more.sec === 0 && (day === undefined || (kept.pending.rounds === 0 && kept.pending.sec === 0))) return kept;
  if (day === undefined) return { ...kept, pending: { rounds: kept.pending.rounds + more.rounds, sec: kept.pending.sec + more.sec } };
  const before = kept.days[day] ?? { rounds: 0, sec: 0 };
  const days: Record<string, DayWork> = { ...kept.days, [day]: { rounds: before.rounds + more.rounds + kept.pending.rounds, sec: before.sec + more.sec + kept.pending.sec } };
  for (const one of Object.keys(days)) if (Number(one) <= day - DAYS_KEPT || Number(one) > day) delete days[one];
  return { days, pending: { rounds: 0, sec: 0 } };
}

/** What the screens show on the day `day`: today, and the seven days that end today. Undefined when there is nothing to show. */
export function tallyOn(kept: Kept, day: number | undefined): FocusTally | undefined {
  // With no day known, what waits is all there is, and it was done since the device came on: today.
  const today = day === undefined ? kept.pending : { rounds: (kept.days[day]?.rounds ?? 0) + kept.pending.rounds, sec: (kept.days[day]?.sec ?? 0) + kept.pending.sec };
  let week = { ...today };
  if (day !== undefined) {
    for (let back = 1; back < WEEK; back++) {
      const one = kept.days[day - back];
      if (one) week = { rounds: week.rounds + one.rounds, sec: week.sec + one.sec };
    }
  }
  const whole = (work: DayWork) => ({ rounds: work.rounds, min: Math.floor(work.sec / 60) });
  const [now, seven] = [whole(today), whole(week)];
  if (seven.min === 0 && seven.rounds === 0) return undefined;
  return { todayMin: now.min, todayRounds: now.rounds, weekMin: seven.min, weekRounds: seven.rounds };
}
