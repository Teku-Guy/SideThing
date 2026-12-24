import { describe, expect, it } from "vitest";
import { alwaysOnDelayMs, AWAKE, clockTime, dateLine, dimOpacity, isIdle, stepWake, WHEEL_PAUSE_MS, type WakeInput } from "./idle";

describe("always-on", () => {
  it("waits one or five minutes, or never", () => {
    expect(alwaysOnDelayMs("1min")).toBe(60_000);
    expect(alwaysOnDelayMs("5min")).toBe(300_000);
    expect(alwaysOnDelayMs("off")).toBeNull();
  });

  it("is idle only once the whole delay has passed", () => {
    expect(isIdle(1000, 60_999, 60_000)).toBe(false);
    expect(isIdle(1000, 61_000, 60_000)).toBe(true);
    expect(isIdle(1000, 9_999_999, null)).toBe(false);
    expect(isIdle(Number.NaN, 5000, 1000)).toBe(false);
  });
});

describe("waking", () => {
  /** Plays inputs from a sleeping screen, and says which of them reach the app. */
  function reach(...inputs: WakeInput[]): boolean[] {
    let state = AWAKE;
    let asleep = true;
    return inputs.map((input) => {
      const step = stepWake(state, asleep, input);
      state = step.state;
      if (step.wakes) asleep = false;
      return !step.swallow;
    });
  }
  const down = (id: number, primary = true): WakeInput => ({ type: "pointerDown", id, primary });
  const move = (id: number): WakeInput => ({ type: "pointerMove", id });
  const up = (id: number): WakeInput => ({ type: "pointerEnd", id });
  const click: WakeInput = { type: "click" };
  const echo: WakeInput = { type: "echo" };
  const press = (key: string, repeat = false): WakeInput => ({ type: "keyDown", key, repeat });
  const release = (key: string): WakeInput => ({ type: "keyUp", key });

  it("swallows a whole touch and lets the whole next one through", () => {
    const touch = [down(1), echo, move(1), up(1), echo, echo, click];
    expect(reach(...touch, ...touch)).toEqual([...touch.map(() => false), ...touch.map(() => true)]);
  });

  it("swallows a second finger that joins the waking one, but not a new touch after a release that was lost", () => {
    expect(reach(down(1), down(2, false), up(2), up(1), click)).toEqual([false, false, false, false, false]);
    expect(reach(down(1), down(2), up(2), click)).toEqual([false, true, true, true]);
  });

  it("swallows a waking key until it is up, and no other", () => {
    expect(reach(press("1"), press("1", true), press("2"), release("2"), release("1"), press("1"), release("1"))).toEqual([false, false, true, true, false, true, true]);
    expect(reach(press("1"), press("1"), release("1"))).toEqual([false, true, true]);
  });

  it("lets go of what went down before the screen slept, without its click", () => {
    expect(reach(up(1), click)).toEqual([true, false]);
    expect(reach(press("1", true), release("1"))).toEqual([false, true]);
  });

  it("swallows a waking turn until the wheel rests", () => {
    const wheel = (at: number): WakeInput => ({ type: "wheel", at });
    expect(reach(wheel(0), wheel(150), wheel(300), wheel(300 + WHEEL_PAUSE_MS), wheel(510))).toEqual([false, false, false, true, true]);
  });

  it("forgets what was down when the window loses focus, but not a click still to come", () => {
    expect(reach(down(1), press("1"), { type: "blur" }, release("1"), click)).toEqual([false, true, true, true, false]);
  });

  it("swallows nothing on a screen that was awake", () => {
    for (const input of [down(1), move(1), up(1), click, echo, press("1"), release("1"), { type: "wheel", at: 0 } as const])
      expect(stepWake(AWAKE, false, input).swallow).toBe(false);
  });
});

describe("dimOpacity", () => {
  it("is clear at full brightness and never fully dark", () => {
    expect(dimOpacity(100)).toBe(0);
    expect(dimOpacity(70)).toBe(0.25);
    expect(dimOpacity(10)).toBe(0.75);
  });
});

describe("clockTime", () => {
  it("writes twelve-hour times", () => {
    expect(clockTime(new Date(2026, 0, 1, 14, 32))).toBe("2:32 PM");
    expect(clockTime(new Date(2026, 0, 1, 0, 5))).toBe("12:05 AM");
    expect(clockTime(new Date(2026, 0, 1, 12, 0))).toBe("12:00 PM");
    expect(clockTime(new Date(Number.NaN))).toBe("");
  });
});

describe("dateLine", () => {
  it("writes the day and the date", () => {
    expect(dateLine(new Date(2026, 11, 23))).toBe("Wednesday, December 23");
    expect(dateLine(new Date(Number.NaN))).toBe("");
  });
});
