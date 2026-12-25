import { movedOn, readingOf } from "../data/clock";
import type { ClockReading } from "../data/types";

/**
 * Where the stand-in gets the time of day from. It has no PC to tell it, so it takes the clock of
 * the browser it runs in, as a PC would send its own, but only when that clock can be believed. The
 * Car Thing has no battery for its clock and starts every time at a date years ago: that is not a
 * time, and the screens then show none. Once a backend is connected, the PC's time comes with its
 * data (`data.clock`) and nothing here is used.
 */

/** When this build was made, or 0 when nobody said (a test, or a server started before the build knew). */
export const builtAt = (): number => (typeof __BUILD_TIME__ === "number" && Number.isFinite(__BUILD_TIME__) ? __BUILD_TIME__ : 0);

/** A clock that reads earlier than the moment the build was made is certainly wrong. */
export const believable = (epochMs: number, built: number = builtAt()): boolean => Number.isFinite(epochMs) && epochMs >= built;

/** What the browser's own clock says (`date`: the moment it shows now), or undefined when it cannot be believed. */
export function browserReading(date: Date, built: number = builtAt()): ClockReading | undefined {
  if (!believable(date.getTime(), built)) return undefined;
  return readingOf({ epochMs: date.getTime(), utcOffsetMin: -date.getTimezoneOffset() });
}

/** The time on a frozen page, and in every reference picture: 2:32 PM on Wednesday, December 23. */
export const FROZEN_READING: ClockReading = { epochMs: Date.UTC(2026, 11, 23, 14, 32, 18), utcOffsetMin: 0 };

/** What `?clock=` asks for: no time at all, or this time of day. Undefined when it asks for nothing. */
export type ClockSwitch = "unknown" | { hours: number; minutes: number } | undefined;

/** That time of day, on the day of the frozen page, so a picture of it is the same every time. */
export function readingAt({ hours, minutes }: { hours: number; minutes: number }): ClockReading {
  return { epochMs: Date.UTC(2026, 11, 23, hours, minutes), utcOffsetMin: 0 };
}

/** The time the stand-in begins with: what the address asks for, else the frozen page's, else the browser's (`browserReading()`), if it can be believed. */
export function firstReading(asked: ClockSwitch, frozen: boolean, browser: ClockReading | undefined): ClockReading | undefined {
  if (asked === "unknown") return undefined;
  if (asked) return readingAt(asked);
  return frozen ? FROZEN_READING : browser;
}

/** A reading, and when it was taken on a clock that only counts on and cannot be set (the page's monotonic clock, in milliseconds). */
export interface Stamped {
  reading: ClockReading | undefined;
  at: number;
}

/** What that reading says by now. */
export const readingNow = ({ reading, at }: Stamped, monotonic: number): ClockReading | undefined => movedOn(reading, monotonic - at);

/** The browser's clock may be set, change its zone, or sleep. This far apart, the reading is taken anew. */
export const OUT_OF_STEP_MS = 2000;

/** True while the reading, counted on, still says what the browser's clock says. */
export function inStep(stamped: Stamped, browser: ClockReading | undefined, monotonic: number): boolean {
  const counted = readingNow(stamped, monotonic);
  if (!counted || !browser) return counted === browser;
  return counted.utcOffsetMin === browser.utcOffsetMin && Math.abs(counted.epochMs - browser.epochMs) < OUT_OF_STEP_MS;
}
