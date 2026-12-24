import { describe, expect, it } from "vitest";
import { alwaysOnDelayMs, clockTime, dateLine, dimOpacity, isIdle } from "./idle";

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
