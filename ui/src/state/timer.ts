import { asPomodoro, clampLength, inSession, otherPhase } from "../data/pomodoro";
import type { Phase, Pomodoro, PomodoroTimer } from "../data/types";

/**
 * The Pomodoro timer's rules: work, break, work, break, until the person stops. Pure functions from
 * one timer to the next. There is no clock in here: time comes in as seconds that passed.
 *
 * What a person might not expect:
 * - A phase that runs out begins the next one by itself, with the seconds that were left over.
 * - Skip always leaves the timer running, also from a pause: it means "the next one, now".
 * - A work phase left early, by Skip or by Stop, counts as a round when at least half of it ran.
 *   When it does not count, the next work phase has the same number, so the round on the screen
 *   and the rounds in the summary never disagree.
 */

/** A phase that began by itself is news for this long. */
export const TURN_SEC = 5;
/** The summary shows for this long. */
export const SUMMARY_SEC = 6;
/** Stop asks first once the session has run longer than this. */
export const ASK_AFTER_SEC = 60;

export interface Lengths {
  workMin: number;
  breakMin: number;
}

/** No session: the two lengths, and Start. */
export function setupTimer({ workMin, breakMin }: Lengths): Pomodoro {
  return asPomodoro({ workMin, breakMin, state: "setup", phase: "work", round: 1, leftSec: workMin * 60, roundsDone: 0, focusedSec: 0, ranSec: 0, endsAt: "" });
}

/** A phase's length in seconds. Never 0, or a session with odd lengths would turn round for ever. */
const lengthSec = (timer: Lengths, phase: Phase) => {
  const minutes = phase === "work" ? timer.workMin : timer.breakMin;
  return (Number.isFinite(minutes) && minutes > 0 ? minutes : 1) * 60;
};

/** Takes the short-lived notes off: a changeover, and the Stop question. */
function plain(timer: PomodoroTimer): PomodoroTimer {
  const { turned: _turned, confirmStop: _confirmStop, ...rest } = timer;
  return rest;
}

/** Whether the work phase that runs now would count as a round if it were left here. */
const countsNow = (timer: PomodoroTimer) => timer.phase === "work" && timer.leftSec <= lengthSec(timer, "work") / 2;

/** The phase after this one, at its full length. `counts` is whether the work phase that is left was a round. */
function nextPhase(timer: PomodoroTimer, counts: boolean): PomodoroTimer {
  const phase = otherPhase(timer.phase);
  const roundsDone = timer.roundsDone + (counts ? 1 : 0);
  return { ...timer, phase, roundsDone, round: phase === "work" ? roundsDone + 1 : timer.round, leftSec: lengthSec(timer, phase), endsAt: "" };
}

/** This phase runs out: the next one begins, and that is news. */
export function phaseOver(timer: Pomodoro): Pomodoro {
  const next = nextPhase(timer, timer.phase === "work");
  return asPomodoro({ ...next, state: "running", turned: { to: next.phase, round: next.round } });
}

/** So many seconds pass. The same timer when nothing in it changes. */
export function passTime(timer: Pomodoro, seconds: number): Pomodoro {
  if (!(seconds > 0) || !Number.isFinite(seconds)) return timer;
  if (timer.state === "summary") {
    const shownSec = (timer.summary?.shownSec ?? 0) + seconds;
    return timer.summary && shownSec < SUMMARY_SEC ? { ...timer, summary: { ...timer.summary, shownSec } } : setupTimer(timer);
  }
  if (timer.state !== "running") return timer;
  let next: PomodoroTimer = { ...timer, ranSec: timer.ranSec + seconds };
  let rest = seconds;
  const run = (sec: number) => {
    next = { ...next, leftSec: next.leftSec - sec, focusedSec: next.focusedSec + (next.phase === "work" ? sec : 0) };
    rest -= sec;
  };
  while (rest >= next.leftSec) {
    run(Math.max(0, next.leftSec));
    next = phaseOver(asPomodoro(next));
    // A page that slept for hours: whole rounds go by at once, and end where they began.
    const [work, pause] = [lengthSec(next, "work"), lengthSec(next, "break")];
    const rounds = Math.floor(rest / (work + pause));
    if (rounds > 0) {
      next = { ...next, round: next.round + rounds, roundsDone: next.roundsDone + rounds, focusedSec: next.focusedSec + rounds * work };
      next = { ...next, turned: { to: next.phase, round: next.round } };
      rest -= rounds * (work + pause);
    }
  }
  run(rest);
  // The changeover is news for as long as the new phase is young, so it needs no clock of its own.
  if (next.turned && lengthSec(next, next.phase) - next.leftSec >= TURN_SEC) {
    const { turned: _turned, ...old } = next;
    next = old;
  }
  return asPomodoro(next);
}

/** Starts a session with the lengths that are set. Does nothing while there is one. */
export function startTimer(timer: Pomodoro): Pomodoro {
  return inSession(timer) ? timer : { ...setupTimer(timer), state: "running", running: true };
}

/** Pauses or goes on, and starts when there is no session. */
export function toggleTimer(timer: Pomodoro): Pomodoro {
  if (!inSession(timer)) return startTimer(timer);
  return asPomodoro({ ...plain(timer), state: timer.state === "running" ? "paused" : "running" });
}

/** Leaves this phase for the next one, which runs. No news: the person did it and knows. */
export function skipPhase(timer: Pomodoro): Pomodoro {
  return inSession(timer) ? asPomodoro({ ...nextPhase(plain(timer), countsNow(timer)), state: "running" }) : timer;
}

/** Ends the session and shows what it came to. With less than a minute of work there is nothing to show. */
export function stopTimer(timer: Pomodoro): Pomodoro {
  if (!inSession(timer)) return timer;
  const setup = setupTimer(timer);
  if (timer.focusedSec < 60) return setup;
  return { ...setup, state: "summary", summary: { rounds: timer.roundsDone + (countsNow(timer) ? 1 : 0), focusedSec: timer.focusedSec, shownSec: 0 } };
}

/** The person wants to stop. A session of under a minute stops there and then, a longer one asks. */
export function askStop(timer: Pomodoro): Pomodoro {
  if (!inSession(timer)) return timer;
  return timer.ranSec > ASK_AFTER_SEC ? { ...timer, confirmStop: true } : stopTimer(timer);
}

/** The answer was to keep going. The timer never stopped, so only the question goes. */
export function cancelStop(timer: Pomodoro): Pomodoro {
  if (!timer.confirmStop) return timer;
  const { confirmStop: _confirmStop, ...rest } = timer;
  return rest;
}

export function dismissTurn(timer: Pomodoro): Pomodoro {
  if (!timer.turned) return timer;
  const { turned: _turned, ...rest } = timer;
  return rest;
}

export const dismissSummary = (timer: Pomodoro): Pomodoro => (timer.state === "summary" ? setupTimer(timer) : timer);

/** Makes one of the lengths longer or shorter. Only before a session, so a length never changes under a phase that runs. */
export function adjustLength(timer: Pomodoro, which: Phase, deltaMin: number): Pomodoro {
  if (timer.state !== "setup" || !Number.isFinite(deltaMin)) return timer;
  const name = which === "work" ? "workMin" : "breakMin";
  const minutes = clampLength(which, timer[name] + deltaMin);
  return minutes === timer[name] ? timer : setupTimer({ ...timer, [name]: minutes });
}
