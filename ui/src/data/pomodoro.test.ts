import { describe, expect, it } from "vitest";
import {
  bigTime,
  clampLength,
  elapsedShare,
  inSession,
  lengthStops,
  nextLine,
  phaseLengthText,
  phaseMinutes,
  phaseName,
  PRESETS,
  presetStops,
  primaryLabel,
  roundLine,
  spentShare,
  statusLine,
  stepOf,
  stopQuestion,
  summaryLine,
  timerCaption,
  timerNotice,
  turnedWords,
} from "./pomodoro";
import { SAMPLE } from "./sample";
import type { PomodoroTimer } from "./types";

/** The sample: work of 50 minutes, 37:42 left, running, ends 3:10 PM. */
const timer = (over: Partial<PomodoroTimer> = {}): PomodoroTimer => ({ ...SAMPLE.pomodoro, ...over });
const ODD = [Number.NaN, Number.POSITIVE_INFINITY, -5, undefined as never];
const setup = timer({ state: "setup", workMin: 25, breakMin: 5, leftSec: 1500, endsAt: "" });

describe("the two lengths", () => {
  it("clampLength gives the nearest that can be set, by each one's own step", () => {
    for (const [asked, given] of [[25, 25], [27, 25], [28, 30], [0, 5], [-40, 5], [181, 180], [Infinity, 180], [-Infinity, 5], [NaN, 25]] as const) expect(clampLength("work", asked)).toBe(given);
    for (const [asked, given] of [[5, 5], [7.4, 7], [0, 1], [61, 60], [NaN, 5]] as const) expect(clampLength("break", asked)).toBe(given);
    expect([stepOf("work"), stepOf("break")]).toEqual([5, 1]);
  });

  it("are written in words, and as – when nobody knows", () => {
    expect([phaseLengthText(timer()), phaseLengthText(timer(), "break"), phaseMinutes(timer({ phase: "break" }))]).toEqual(["50 min", "10 min", 10]);
    expect(phaseLengthText(timer({ workMin: 90 }))).toBe("1 h 30 min");
    for (const workMin of [0, ...ODD]) expect([phaseLengthText(timer({ workMin })), phaseMinutes(timer({ workMin }))]).toEqual(["–", 0]);
  });

  it("lengthStops has all a look needs to draw them", () => {
    expect(lengthStops(setup, { index: 0, setting: "work" })).toEqual([
      { which: "work", index: 0, name: "Work", label: "Work length", value: "25 min", minutes: 25, step: 5, focused: true, open: true, canLess: true, canMore: true },
      { which: "break", index: 1, name: "Break", label: "Break length", value: "5 min", minutes: 5, step: 1, focused: false, open: false, canLess: true, canMore: true },
    ]);
    const ends = (workMin: number, breakMin: number) => lengthStops(timer({ workMin, breakMin })).map(({ canLess, canMore }) => [canLess, canMore]);
    // At its shortest a length can still go one step down: work to a stopwatch, the break to none.
    expect(ends(5, 60)).toEqual([[true, true], [true, false]]);
    expect(ends(180, 1)).toEqual([[true, false], [true, true]]);
  });
});

describe("the presets", () => {
  it("presetStops has all a look needs to draw them", () => {
    expect(presetStops(setup, { preset: 1 })).toEqual([
      { id: "classic", name: "Classic", label: "25 / 5", spoken: "Classic, 25 minutes work, 5 minutes break", active: true, focused: false },
      { id: "long", name: "Long focus", label: "50 / 10", spoken: "Long focus, 50 minutes work, 10 minutes break", active: false, focused: true },
      { id: "short", name: "Short", label: "15 / 3", spoken: "Short, 15 minutes work, 3 minutes break", active: false, focused: false },
    ]);
  });

  it("only the one with both lengths of the timer is active, and none when they are not known", () => {
    const active = (workMin: number, breakMin: number) => presetStops({ ...setup, workMin, breakMin }).filter((stop) => stop.active).map(({ id }) => id);
    expect([active(50, 10), active(15, 3), active(25, 10), active(30, 5), active(0, 0), active(NaN, 5)]).toEqual([["long"], ["short"], [], [], [], []]);
    expect(presetStops(setup).some((stop) => stop.focused)).toBe(false);
  });

  it("are lengths that can be set, or using one would not make it active", () => {
    for (const { workMin, breakMin } of PRESETS) expect([clampLength("work", workMin), clampLength("break", breakMin)]).toEqual([workMin, breakMin]);
  });
});

describe("the words of the session", () => {
  const paused = timer({ state: "paused", endsAt: "" });
  const summary = timer({ state: "summary", endsAt: "", summary: { rounds: 3, focusedSec: 75 * 60, shownSec: 0 } });

  it("say what it is and what it does", () => {
    const all = [setup, timer({ round: 3 }), paused, summary].map((one) => [timerCaption(one), statusLine(one), primaryLabel(one), inSession(one)]);
    expect(all).toEqual([
      ["25 min work · 5 min break", "Ready", "Start", false],
      ["Work · Round 3", "Ends 3:10 PM", "Pause", true],
      ["Work · Round 1", "Paused", "Resume", true],
      ["Session done", "Session done", "Start", false],
    ]);
    for (const endsAt of ["", "  ", undefined as never]) expect(statusLine(timer({ endsAt }))).toBe("Running");
    expect([phaseName("work"), phaseName("break")]).toEqual(["Work", "Break"]);
    for (const round of ODD) expect(roundLine({ round })).toBe("Round 1");
  });

  it("say what comes next, during a session only", () => {
    expect(nextLine(timer())).toBe("Next: Break · 10 min");
    expect(nextLine(timer({ phase: "break", state: "paused" }))).toBe("Next: Work · 50 min");
    expect(nextLine(timer({ breakMin: 0 }))).toBe("Next: Break");
    expect([nextLine(setup), nextLine(summary)]).toEqual(["", ""]);
  });

  it("say what has just begun", () => {
    expect(turnedWords(timer())).toBeNull();
    expect(turnedWords(timer({ phase: "break", turned: { to: "break", round: 3 } }))).toEqual({ caption: "Round 3 done", headline: "Break time", length: "10 min", line: "Break time · 10 min" });
    expect(turnedWords(timer({ turned: { to: "work", round: 4 } }))).toEqual({ caption: "Round 4", headline: "Back to work", length: "50 min", line: "Back to work · 50 min" });
    expect(turnedWords(timer({ workMin: 0, turned: { to: "work", round: 4 } }))).toMatchObject({ length: "", line: "Back to work" });
  });

  it("ask before a stop, and sum up after it", () => {
    expect(stopQuestion(timer({ round: 3, focusedSec: 4500 }))).toEqual({ title: "Stop the session?", line: "Round 3 · 1 h 15 min focused", stop: "Stop", keep: "Keep going" });
    expect(stopQuestion(timer({ focusedSec: 59 })).line).toBe("Round 1");
    const sum = (rounds: number, focusedSec: number) => summaryLine({ summary: { rounds, focusedSec, shownSec: 0 } });
    expect([summaryLine(summary), sum(1, 1500), sum(0, 12 * 60 + 59)]).toEqual(["3 rounds · 1 h 15 min focused", "1 round · 25 min focused", "12 min focused"]);
    expect(summaryLine(timer())).toBe("");
  });

  it("timerNotice names the one that is up, the question before a changeover", () => {
    const turned = { to: "work" as const, round: 1 };
    expect([timer(), timer({ turned }), timer({ turned, confirmStop: true }), summary].map(timerNotice)).toEqual([null, "turn", "stop", "summary"]);
  });
});

describe("spentShare", () => {
  it("is the part of the phase that is over, during a session", () => {
    expect(spentShare(timer())).toBeCloseTo(0.246, 10);
    expect(spentShare(timer({ phase: "break", leftSec: 150 }))).toBe(0.75);
    expect([spentShare(setup), spentShare(timer({ workMin: 0 }))]).toEqual([0, 0]);
  });
  it("elapsedShare stays between 0 and 1 and survives odd input", () => {
    expect([elapsedShare(3000, 0), elapsedShare(3000, 3100), elapsedShare(0, 10), elapsedShare(Number.NaN, 10)]).toEqual([1, 0, 0, 0]);
  });
});

describe("bigTime", () => {
  it("is minutes and seconds under 100 minutes", () => {
    expect(bigTime(2262)).toEqual({ text: "37:42", unit: "", spoken: "37 minutes 42 seconds left" });
    expect(bigTime(61.9)).toEqual({ text: "1:01", unit: "", spoken: "1 minute 1 second left" });
    expect(bigTime(5999).text).toBe("99:59");
  });
  it("is hours and minutes from there up", () => {
    expect(bigTime(6000)).toEqual({ text: "1:40", unit: "h", spoken: "1 hour 40 minutes left" });
    expect(bigTime(180 * 60)).toEqual({ text: "3:00", unit: "h", spoken: "3 hours 0 minutes left" });
    expect(bigTime(180 * 60 - 1).text).toBe("2:59");
  });
  it("is never wider than five characters", () => {
    for (const sec of [0, 599, 5999, 6000, 35999, 36000, 359999, 360000, 1e12]) expect(bigTime(sec).text.length).toBeLessThanOrEqual(5);
    expect(bigTime(1e12)).toMatchObject({ text: "99:59", unit: "h" });
  });
  it("reads odd input as no time left", () => {
    for (const odd of ODD) expect(bigTime(odd)).toMatchObject({ text: "0:00", unit: "" });
  });
});
