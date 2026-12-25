import { afterEach, describe, expect, it, vi } from "vitest";
import { clockTime, dateLine, wallClock } from "../data/clock";
import { believable, browserReading, builtAt, firstReading, FROZEN_READING, inStep, OUT_OF_STEP_MS, readingAt, readingNow } from "./standinClock";

const BUILT = Date.UTC(2026, 11, 25, 10, 0);

afterEach(() => vi.unstubAllGlobals());

describe("whether the browser's clock can be believed", () => {
  it("cannot when it reads earlier than the moment the build was made", () => {
    // The Car Thing after power-up: a date in 2024.
    expect(believable(Date.UTC(2024, 0, 1, 0, 3), BUILT)).toBe(false);
    expect(believable(BUILT - 1, BUILT)).toBe(false);
    expect(believable(BUILT, BUILT)).toBe(true);
    expect(believable(Date.UTC(2027, 5, 1), BUILT)).toBe(true);
    expect(believable(Number.NaN, BUILT)).toBe(false);
  });

  it("gives the browser's moment and zone, or nothing", () => {
    const date = new Date(Date.UTC(2027, 0, 5, 14, 32));
    expect(browserReading(date, BUILT)).toEqual({ epochMs: date.getTime(), utcOffsetMin: -date.getTimezoneOffset() });
    // What it shows is what the browser's own clock shows.
    expect(wallClock(browserReading(date, BUILT))).toMatchObject({ day: date.getDate(), hours: date.getHours(), minutes: date.getMinutes(), weekday: date.getDay() });
    expect(browserReading(new Date(Date.UTC(2024, 0, 1)), BUILT)).toBeUndefined();
    expect(browserReading(new Date(Number.NaN), 0)).toBeUndefined();
  });

  it("takes the build's time from the build, and believes anything when there is none", () => {
    expect(builtAt()).toBe(0);
    expect(browserReading(new Date(Date.UTC(2024, 0, 1)))).toBeDefined();
    vi.stubGlobal("__BUILD_TIME__", BUILT);
    expect(builtAt()).toBe(BUILT);
    expect(browserReading(new Date(Date.UTC(2024, 0, 1)))).toBeUndefined();
    expect(browserReading(new Date(BUILT + 1))).toBeDefined();
    vi.stubGlobal("__BUILD_TIME__", "soon");
    expect(builtAt()).toBe(0);
  });
});

describe("the time the stand-in begins with", () => {
  const browser = { epochMs: Date.UTC(2027, 0, 5, 9, 0), utcOffsetMin: -480 };

  it("is the browser's when that is believed, and none when it is not", () => {
    expect(firstReading(undefined, false, browser)).toBe(browser);
    expect(firstReading(undefined, false, undefined)).toBeUndefined();
  });

  it("is the same on every frozen page: 2:32 PM on Wednesday, December 23", () => {
    const frozen = firstReading(undefined, true, browser);
    expect(frozen).toBe(FROZEN_READING);
    expect([clockTime(wallClock(frozen)), dateLine(wallClock(frozen))]).toEqual(["2:32 PM", "Wednesday, December 23"]);
    // Also where the browser's clock is not believed: a picture taken on the device is the same one.
    expect(firstReading(undefined, true, undefined)).toBe(FROZEN_READING);
  });

  it("is what the address asks for, frozen or not", () => {
    for (const frozen of [true, false]) {
      expect(firstReading("unknown", frozen, browser)).toBeUndefined();
      expect(clockTime(wallClock(firstReading({ hours: 9, minutes: 15 }, frozen, browser)))).toBe("9:15 AM");
    }
    expect(dateLine(wallClock(readingAt({ hours: 23, minutes: 59 })))).toBe("Wednesday, December 23");
  });
});

describe("keeping in step with the browser", () => {
  const reading = { epochMs: Date.UTC(2027, 0, 5, 9, 0), utcOffsetMin: 60 };
  const stamped = { reading, at: 5000 };
  const browserAt = (ms: number, utcOffsetMin = 60) => ({ epochMs: reading.epochMs + ms, utcOffsetMin });

  it("counts on with a clock that only measures", () => {
    expect(readingNow(stamped, 5000)).toEqual(reading);
    expect(readingNow(stamped, 65_000)).toEqual(browserAt(60_000));
    expect(readingNow({ reading: undefined, at: 0 }, 65_000)).toBeUndefined();
  });

  it("is in step while both say the same, and not once the browser's clock was set, changed zone, or slept", () => {
    expect(inStep(stamped, browserAt(60_000), 65_000)).toBe(true);
    expect(inStep(stamped, browserAt(60_000 + OUT_OF_STEP_MS - 1), 65_000)).toBe(true);
    expect(inStep(stamped, browserAt(60_000 + OUT_OF_STEP_MS), 65_000)).toBe(false);
    expect(inStep(stamped, browserAt(60_000 - 3_600_000), 65_000)).toBe(false);
    expect(inStep(stamped, browserAt(60_000, 120), 65_000)).toBe(false);
  });

  it("is out of step when one of them knows the time and the other does not", () => {
    expect(inStep(stamped, undefined, 5000)).toBe(false);
    expect(inStep({ reading: undefined, at: 0 }, browserAt(0), 5000)).toBe(false);
    expect(inStep({ reading: undefined, at: 0 }, undefined, 5000)).toBe(true);
  });
});

describe("the time from the page's server", () => {
  it("reads a Date header and adds half a second", async () => {
    const { dateHeaderMs } = await import("./standinClock");
    expect(dateHeaderMs("Fri, 25 Dec 2026 18:40:00 GMT")).toBe(Date.UTC(2026, 11, 25, 18, 40, 0) + 500);
    expect(dateHeaderMs(null)).toBeUndefined();
    expect(dateHeaderMs("soon")).toBeUndefined();
  });

  it("counts on from what the server said, in the browser's zone", async () => {
    const { serverReading } = await import("./standinClock");
    const said = Date.UTC(2026, 11, 25, 18, 40, 0);
    const reading = serverReading({ epochMs: said, at: 1000 }, 61_000, 0, () => -480);
    expect(reading).toEqual({ epochMs: said + 60_000, utcOffsetMin: -480 });
  });

  it("gives nothing when the server never said, or said a time before the build", async () => {
    const { serverReading } = await import("./standinClock");
    expect(serverReading(undefined, 0, 0)).toBeUndefined();
    expect(serverReading({ epochMs: 1000, at: 0 }, 0, 2000, () => 0)).toBeUndefined();
  });
});
