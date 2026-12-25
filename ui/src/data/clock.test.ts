import { describe, expect, it } from "vitest";
import { atTimeOfDay, clockTime, dateLine, endTime, greetingAt, isNightAt, movedOn, msToNextMinute, readingOf, wallClock, type WallClock } from "./clock";
import { statusLine } from "./pomodoro";
import { SAMPLE } from "./sample";

const utc = (...parts: [number, number, number, number?, number?, number?]) => Date.UTC(...parts);
/** A reading: this moment in UTC, in a zone `utcOffsetMin` ahead of it. */
const said = (epochMs: number, utcOffsetMin = 0) => ({ epochMs, utcOffsetMin });
const at = (hours: number, minutes = 0): WallClock => ({ year: 2026, month: 11, day: 23, weekday: 3, hours, minutes });

describe("wallClock", () => {
  it("shows the moment in the zone it was said in, whatever zone this machine is in", () => {
    expect(wallClock(said(utc(2026, 11, 23, 14, 32, 18)))).toEqual({ year: 2026, month: 11, day: 23, weekday: 3, hours: 14, minutes: 32 });
    expect(wallClock(said(utc(2026, 11, 23, 14, 32), -300))).toMatchObject({ day: 23, hours: 9, minutes: 32 });
    expect(wallClock(said(utc(2026, 11, 23, 14, 32), 330))).toMatchObject({ day: 23, hours: 20, minutes: 2 });
  });

  it("moves on from the moment it was said", () => {
    const from = said(utc(2026, 11, 23, 14, 32, 18));
    expect(wallClock(from, 41_000)).toMatchObject({ hours: 14, minutes: 32 });
    expect(wallClock(from, 42_000)).toMatchObject({ hours: 14, minutes: 33 });
    expect(wallClock(from, 3 * 3_600_000)).toMatchObject({ hours: 17, minutes: 32 });
    expect(movedOn(from, 1000)).toEqual(said(from.epochMs + 1000));
  });

  it("crosses midnight, the month and the year by the zone's own day", () => {
    // 23:50 UTC is ten to one the next morning an hour east, and still the same evening five hours west.
    const late = utc(2026, 11, 31, 23, 50);
    expect(wallClock(said(late, 60))).toEqual({ year: 2027, month: 0, day: 1, weekday: 5, hours: 0, minutes: 50 });
    expect(wallClock(said(late, -300))).toMatchObject({ year: 2026, month: 11, day: 31, weekday: 4, hours: 18, minutes: 50 });
    expect(wallClock(said(late), 10 * 60_000)).toMatchObject({ year: 2027, month: 0, day: 1, hours: 0, minutes: 0 });
    expect(dateLine(wallClock(said(late, 60)))).toBe("Friday, January 1");
  });

  it("takes a new zone from the next reading: the same moment reads an hour later after the clocks go forward", () => {
    const moment = utc(2026, 2, 29, 1, 30);
    expect(clockTime(wallClock(said(moment, 0)))).toBe("1:30 AM");
    expect(clockTime(wallClock(said(moment, 60)))).toBe("2:30 AM");
  });

  it("is not known for a reading that is none, or is out of range", () => {
    const odd = [undefined, null, {}, 5, "now", said(Number.NaN), said(-1), said(0), said(9e15), said(utc(2026, 0, 1), 15 * 60), said(utc(2026, 0, 1), -13 * 60), said(utc(2026, 0, 1), 0.5), said(utc(2026, 0, 1), Number.NaN), { epochMs: utc(2026, 0, 1) }, { utcOffsetMin: 0 }];
    for (const one of odd) {
      expect([one, readingOf(one)]).toEqual([one, undefined]);
      expect(wallClock(one as never)).toBeUndefined();
    }
    expect(readingOf({ epochMs: 5, utcOffsetMin: 840, more: 1 })).toEqual({ epochMs: 5, utcOffsetMin: 840 });
    expect(wallClock(said(utc(2026, 0, 1)), Number.NaN)).toMatchObject({ hours: 0, minutes: 0 });
  });

  it("knows how long the minute it shows still lasts", () => {
    expect(msToNextMinute(said(utc(2026, 11, 23, 14, 32, 18)), 0)).toBe(42_000);
    expect(msToNextMinute(said(utc(2026, 11, 23, 14, 32, 18)), 42_000)).toBe(60_000);
    // A zone a quarter of an hour off still turns its minute with everybody else's, and one 30 seconds on does not.
    expect(msToNextMinute(said(utc(2026, 11, 23, 14, 32, 18), 345), 1_500)).toBe(40_500);
  });
});

describe("clockTime", () => {
  it("is a 12-hour clock, also at midnight and at noon", () => {
    expect([at(14, 32), at(0, 5), at(12, 0), at(11, 59), at(23, 59)].map(clockTime)).toEqual(["2:32 PM", "12:05 AM", "12:00 PM", "11:59 AM", "11:59 PM"]);
  });
  it("is empty when the time is not known, or is no time", () => {
    expect([undefined, at(Number.NaN), at(24), at(3, 60), at(3.5)].map(clockTime)).toEqual(["", "", "", "", ""]);
  });
});

describe("what goes by the time of day", () => {
  it("writes the day and the date, and nothing when they are not known", () => {
    expect(dateLine(at(0))).toBe("Wednesday, December 23");
    expect([undefined, { ...at(0), weekday: 7 }, { ...at(0), month: 12 }, { ...at(0), day: 0 }].map(dateLine)).toEqual(["", "", "", ""]);
  });

  it("greets by the time of day, and without one when it is not known", () => {
    expect([4, 5, 11, 12, 17, 18].map((hour) => greetingAt(at(hour)))).toEqual(["Good evening", "Good morning", "Good morning", "Good afternoon", "Good afternoon", "Good evening"]);
    expect([greetingAt(undefined), greetingAt(at(Number.NaN))]).toEqual(["Hello", "Hello"]);
  });

  it("is night from seven to six, and day when nobody knows", () => {
    expect([5, 6, 18, 19, 0].map((hour) => isNightAt(at(hour)))).toEqual([true, false, false, true, true]);
    expect(isNightAt(undefined)).toBe(false);
  });

  it("says when a time that is left ends, across midnight too, and not without a clock", () => {
    expect(endTime(said(utc(2026, 11, 23, 14, 32, 18)), 2262)).toBe("3:10 PM");
    expect(endTime(said(utc(2026, 11, 23, 23, 50), 60), 37 * 60)).toBe("1:27 AM");
    expect(endTime(said(utc(2026, 11, 23, 14, 32)), Number.NaN)).toBe("2:32 PM");
    expect(endTime(undefined, 600)).toBe("");
  });
});

describe("atTimeOfDay", () => {
  it("changes nothing at the time the sample was made for", () => {
    expect(atTimeOfDay(SAMPLE, at(14, 32))).toBe(SAMPLE);
  });

  it("greets for the hour it is", () => {
    const morning = atTimeOfDay(SAMPLE, at(9, 15));
    expect(morning.deck.greeting).toBe("Good morning");
    expect(morning.pomodoro).toEqual(SAMPLE.pomodoro);
    expect(morning.deck.tiles).toBe(SAMPLE.deck.tiles);
  });

  it("with the time not known greets without one and says no end time, while the timer counts on", () => {
    const blind = atTimeOfDay(SAMPLE, undefined);
    expect(blind.deck.greeting).toBe("Hello");
    expect(blind.pomodoro).toEqual({ ...SAMPLE.pomodoro, endsAt: "" });
    expect(statusLine(blind.pomodoro)).toBe("Running");
    expect(statusLine(SAMPLE.pomodoro)).toBe("Ends 3:10 PM");
    expect(atTimeOfDay(blind, undefined)).toBe(blind);
  });
});
