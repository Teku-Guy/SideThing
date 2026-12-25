import { describe, expect, it } from "vitest";
import { clockTime } from "./clock";

describe("clockTime", () => {
  it("is a 12-hour clock, also at midnight and at noon", () => {
    const at = (hour: number, minute: number) => clockTime(new Date(2026, 0, 1, hour, minute));
    expect([at(14, 32), at(0, 5), at(12, 0), at(11, 59)]).toEqual(["2:32 PM", "12:05 AM", "12:00 PM", "11:59 AM"]);
  });
  it("is empty for a date that is none", () => {
    expect(clockTime(new Date(Number.NaN))).toBe("");
  });
});
