import { describe, expect, it } from "vitest";
import type { PomodoroTimer } from "../data/types";
import { adjustLength, askStop, ASK_AFTER_SEC, cancelStop, dismissSummary, dismissTurn, passTime, setLengths, setupTimer, skipPhase, startTimer, stopTimer, SUMMARY_SEC, toggleTimer, TURN_SEC } from "./timer";

const MIN = 60;
const setup = setupTimer({ workMin: 25, breakMin: 5 });
const running = startTimer(setup);
const with_ = (from: PomodoroTimer, over: Partial<PomodoroTimer>) => ({ ...from, ...over });
/** Lets the time pass in steps, as the page's clock does. */
const ticks = (from: PomodoroTimer, count: number, each = 1) => Array.from({ length: count }).reduce<PomodoroTimer>((timer) => passTime(timer, each), from);

describe("starting and pausing", () => {
  it("starts the first round of work with the lengths that are set", () => {
    expect(running).toMatchObject({ state: "running", phase: "work", round: 1, leftSec: 1500, roundsDone: 0, focusedSec: 0, ranSec: 0, workMin: 25, breakMin: 5 });
    expect(startTimer(running)).toBe(running);
    const paused = toggleTimer(running);
    expect(startTimer(paused)).toBe(paused);
    expect(toggleTimer(setup)).toEqual(running);
  });

  it("counts nothing before it starts or while it is paused, and goes on where it was", () => {
    expect(passTime(setup, 99)).toBe(setup);
    const paused = toggleTimer(passTime(running, 100));
    expect(paused.state).toBe("paused");
    expect(passTime(paused, 9999)).toBe(paused);
    expect(passTime(toggleTimer(paused), 10)).toMatchObject({ state: "running", leftSec: 1390, focusedSec: 110, ranSec: 110 });
  });

  it("takes no time from an odd number", () => {
    for (const odd of [0, -5, NaN, Infinity]) expect(passTime(running, odd)).toBe(running);
  });
});

describe("the loop", () => {
  it("goes from work to the break and back by itself, and says so for a few seconds", () => {
    const rest = passTime(running, 25 * MIN);
    expect(rest).toMatchObject({ state: "running", phase: "break", round: 1, leftSec: 300, roundsDone: 1, focusedSec: 1500, turned: { to: "break", round: 1 } });
    expect(passTime(rest, TURN_SEC - 1)).toMatchObject({ leftSec: 296, turned: { to: "break" } });
    expect(passTime(rest, TURN_SEC)).not.toHaveProperty("turned");
    const work = passTime(rest, 5 * MIN);
    expect(work).toMatchObject({ state: "running", phase: "work", round: 2, leftSec: 1500, roundsDone: 1, focusedSec: 1500, turned: { to: "work", round: 2 } });
  });

  it("gives the seconds left over to the next phase", () => {
    expect(passTime(running, 25 * MIN + 2.5)).toMatchObject({ phase: "break", leftSec: 297.5, turned: { to: "break" } });
    // Too late to be news.
    expect(passTime(running, 25 * MIN + 60)).toMatchObject({ phase: "break", leftSec: 240 });
    expect(passTime(running, 25 * MIN + 60)).not.toHaveProperty("turned");
  });

  it("runs through many phases with the work counted to the second", () => {
    const seen: string[] = [];
    let timer = running;
    for (let second = 0; second < 4 * 30 * MIN; second++) {
      const next = passTime(timer, 1);
      if (next.phase !== timer.phase) seen.push(`${next.phase} ${next.round}`);
      timer = next;
    }
    expect(seen).toEqual(["break 1", "work 2", "break 2", "work 3", "break 3", "work 4", "break 4", "work 5"]);
    expect(timer).toMatchObject({ round: 5, roundsDone: 4, focusedSec: 4 * 25 * MIN, ranSec: 4 * 30 * MIN, leftSec: 25 * MIN });
  });

  it("comes to the same in one step as in many, however long the page slept", () => {
    for (const total of [1499, 1500, 1501, 1800, 5000, 100 * 1800 + 1700, 100 * 1800 + 77]) {
      const { turned: _a, ...step } = passTime(running, total);
      const { turned: _b, ...many } = ticks(running, total);
      expect(step).toEqual(many);
    }
    expect(passTime(running, 1e9).state).toBe("running");
  });

  it("does not go round for ever when a length is not known", () => {
    expect(passTime(with_(running, { workMin: 0, breakMin: NaN, leftSec: 0 }), 1000).state).toBe("running");
  });

  it("can be paused just before a changeover and just after", () => {
    const last = toggleTimer(passTime(running, 25 * MIN - 1));
    expect(ticks(last, 10)).toBe(last);
    const over = passTime(toggleTimer(last), 1);
    expect(over).toMatchObject({ phase: "break", leftSec: 300, focusedSec: 1500, turned: { to: "break" } });
    // The notice goes with the pause, and the break waits.
    const waiting = toggleTimer(over);
    expect(waiting).toMatchObject({ state: "paused", phase: "break", leftSec: 300 });
    expect(waiting).not.toHaveProperty("turned");
    expect(passTime(toggleTimer(waiting), 300)).toMatchObject({ phase: "work", round: 2, focusedSec: 1500 });
  });

  it("puts the notice away without touching the time", () => {
    const over = passTime(running, 25 * MIN + 1);
    expect(dismissTurn(over)).toEqual({ ...over, turned: undefined });
    expect(dismissTurn(running)).toBe(running);
  });
});

describe("skipping", () => {
  it("goes to the next phase at once, and is no news", () => {
    const skipped = skipPhase(passTime(running, 60));
    expect(skipped).toMatchObject({ state: "running", phase: "break", leftSec: 300 });
    expect(skipped).not.toHaveProperty("turned");
    expect(skipPhase(setup)).toBe(setup);
  });

  it("runs on from a pause too", () => {
    expect(skipPhase(toggleTimer(passTime(running, 60)))).toMatchObject({ state: "running", phase: "break" });
  });

  it.each([
    [749, 0, 1],
    [750, 1, 2],
    [1499, 1, 2],
  ])("work left after %i of 1500 seconds makes %i rounds, and the next work phase is round %i", (sec, done, next) => {
    const rest = skipPhase(passTime(running, sec));
    expect(rest).toMatchObject({ round: 1, roundsDone: done, focusedSec: sec });
    expect(skipPhase(rest)).toMatchObject({ phase: "work", round: next, roundsDone: done, focusedSec: sec });
  });
});

describe("stopping", () => {
  it("asks once the session has run for over a minute, breaks included, and the timer goes on meanwhile", () => {
    expect(askStop(passTime(running, ASK_AFTER_SEC))).toMatchObject({ state: "summary" });
    const asked = askStop(passTime(running, ASK_AFTER_SEC + 1));
    expect(asked).toMatchObject({ state: "running", confirmStop: true });
    expect(passTime(asked, 10)).toMatchObject({ confirmStop: true, leftSec: asked.leftSec - 10 });
    // Also across a changeover.
    expect(passTime(asked, 25 * MIN)).toMatchObject({ confirmStop: true, phase: "break" });
    const inBreak = passTime(skipPhase(passTime(running, 5)), 100);
    expect(askStop(inBreak).confirmStop).toBe(true);
    expect(askStop(setup)).toBe(setup);
  });

  it("keeps going when the answer is no", () => {
    const timer = passTime(running, 100);
    expect(cancelStop(askStop(timer))).toEqual(timer);
    expect(cancelStop(timer)).toBe(timer);
  });

  it("sums the session up, and then the lengths are there again", () => {
    const third = passTime(running, 2 * 30 * MIN + 13 * MIN);
    const over = stopTimer(askStop(third));
    // Thirteen of twenty-five minutes are over half, so that is a round.
    expect(over).toMatchObject({ state: "summary", leftSec: 1500, summary: { rounds: 3, focusedSec: 63 * MIN, shownSec: 0 } });
    expect(over).not.toHaveProperty("confirmStop");
    expect(stopTimer(passTime(running, 2 * 30 * MIN + 12 * MIN)).summary).toMatchObject({ rounds: 2, focusedSec: 62 * MIN });
    expect(passTime(over, SUMMARY_SEC - 1).state).toBe("summary");
    expect(passTime(over, SUMMARY_SEC)).toEqual(setup);
    expect(dismissSummary(over)).toEqual(setup);
    expect(dismissSummary(running)).toBe(running);
  });

  it("has nothing to sum up under a minute of work", () => {
    expect(stopTimer(passTime(running, 59))).toEqual(setup);
    expect(stopTimer(passTime(skipPhase(passTime(running, 5)), 200))).toEqual(setup);
  });

  it("works from a pause", () => {
    expect(askStop(toggleTimer(passTime(running, 100)))).toMatchObject({ state: "paused", confirmStop: true });
    expect(stopTimer(toggleTimer(passTime(running, 100))).state).toBe("summary");
  });
});

describe("the two lengths", () => {
  it("change by their own steps, each on its own", () => {
    expect(adjustLength(setup, "work", 5)).toMatchObject({ workMin: 30, breakMin: 5, leftSec: 1800 });
    expect(adjustLength(setup, "break", 5)).toMatchObject({ workMin: 25, breakMin: 10, leftSec: 1500 });
  });

  it("stay inside their limits", () => {
    expect([adjustLength(setup, "work", 999).workMin, adjustLength(setup, "work", -999).workMin]).toEqual([180, 5]);
    expect([adjustLength(setup, "break", 999).breakMin, adjustLength(setup, "break", -999).breakMin]).toEqual([60, 1]);
    expect(adjustLength(setup, "work", NaN)).toBe(setup);
  });

  it("stand still during a session", () => {
    for (const timer of [running, toggleTimer(running), stopTimer(passTime(running, 100))]) expect(adjustLength(timer, "work", 5)).toBe(timer);
  });

  it("can be set both at once, inside their limits and before a session only", () => {
    expect(setLengths(setup, { workMin: 50, breakMin: 10 })).toEqual(setupTimer({ workMin: 50, breakMin: 10 }));
    expect(setLengths(setup, { workMin: 999, breakMin: 0 })).toMatchObject({ workMin: 180, breakMin: 1, leftSec: 180 * MIN });
    expect(setLengths(setup, { workMin: 25, breakMin: 5 })).toBe(setup);
    for (const timer of [running, toggleTimer(running), stopTimer(passTime(running, 100))]) expect(setLengths(timer, { workMin: 50, breakMin: 10 })).toBe(timer);
  });
});

it("never changes the timer it was given", () => {
  const given = [setup, running, passTime(running, 1501), toggleTimer(running)];
  const before = structuredClone(given);
  for (const timer of given) for (const act of [toggleTimer, skipPhase, askStop, stopTimer, dismissTurn, (one: PomodoroTimer) => passTime(one, 9999)]) act(timer);
  expect(given).toEqual(before);
});

describe("a countdown and a stopwatch", () => {
  const plain = setupTimer({ workMin: 5, breakMin: 1 });
  const countdown = adjustLength(plain, "break", -1);
  const stopwatch = adjustLength(plain, "work", -5);

  it("a length turned one step below its shortest makes another timer, and turned up again a Pomodoro", () => {
    expect(countdown).toMatchObject({ kind: "countdown", workMin: 5, breakMin: 1, state: "setup" });
    expect(stopwatch).toMatchObject({ kind: "stopwatch", workMin: 5, breakMin: 1, state: "setup" });
    expect(adjustLength(countdown, "break", -1)).toBe(countdown);
    expect(adjustLength(stopwatch, "work", -5)).toBe(stopwatch);
    expect(adjustLength(countdown, "break", 1)).toEqual(plain);
    expect(adjustLength(stopwatch, "work", 5)).toEqual(plain);
    // Not from above the shortest in one go: that only reaches the shortest.
    expect(adjustLength(setupTimer({ workMin: 10, breakMin: 3 }), "break", -5)).toMatchObject({ breakMin: 1 });
    expect(adjustLength(setupTimer({ workMin: 10, breakMin: 3 }), "break", -5).kind).toBeUndefined();
  });

  it("a stopwatch has no break to set, a countdown's work can still be set, and a preset is a Pomodoro again", () => {
    expect(adjustLength(stopwatch, "break", 1)).toBe(stopwatch);
    expect(adjustLength(countdown, "work", 5)).toMatchObject({ kind: "countdown", workMin: 10 });
    expect(adjustLength(countdown, "work", -5)).toMatchObject({ kind: "stopwatch" });
    expect(setLengths(countdown, { workMin: 25, breakMin: 5 }).kind).toBeUndefined();
    expect(setLengths(countdown, { workMin: 5, breakMin: 1 }).kind).toBeUndefined();
  });

  it("a countdown runs the work length once and then says that the time is up, until it is put away", () => {
    const running = passTime(startTimer(countdown), 100);
    expect(running).toMatchObject({ kind: "countdown", state: "running", phase: "work", leftSec: 200, focusedSec: 0 });
    const up = passTime(running, 200);
    expect(up).toMatchObject({ kind: "countdown", state: "summary", summary: { ended: { what: "timeUp", sec: 300 } } });
    expect(passTime(up, 3600)).toBe(up);
    expect(passTime(startTimer(countdown), 9999).state).toBe("summary");
    expect(dismissSummary(up)).toEqual(countdown);
  });

  it("a stopwatch counts up, and Stop says what it counted without asking", () => {
    const running = passTime(startTimer(stopwatch), 754);
    expect(running).toMatchObject({ kind: "stopwatch", state: "running", leftSec: 754, focusedSec: 0, ranSec: 754 });
    expect(passTime(toggleTimer(running), 100).leftSec).toBe(754);
    const stopped = askStop(running);
    expect(stopped).toMatchObject({ kind: "stopwatch", state: "summary", summary: { ended: { what: "stopwatch", sec: 754 } } });
    expect(passTime(stopped, 3600)).toBe(stopped);
    expect(askStop(startTimer(stopwatch))).toEqual(stopwatch);
    expect(passTime(startTimer(stopwatch), 1e7).leftSec).toBe(86_400);
  });

  it("Skip begins either again, running, and a countdown stopped early says nothing", () => {
    expect(skipPhase(toggleTimer(passTime(startTimer(countdown), 100)))).toMatchObject({ kind: "countdown", state: "running", leftSec: 300, ranSec: 0 });
    expect(skipPhase(passTime(startTimer(stopwatch), 100))).toMatchObject({ kind: "stopwatch", state: "running", leftSec: 0 });
    expect(askStop(passTime(startTimer(countdown), 100))).toMatchObject({ confirmStop: true });
    expect(stopTimer(passTime(startTimer(countdown), 100))).toEqual(countdown);
  });
});
