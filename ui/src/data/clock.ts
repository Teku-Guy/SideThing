import type { ClockReading, SampleData } from "./types";
import { HELLO } from "./words";

/**
 * The time of day. The device has no clock of its own that can be trusted, so the time is whatever
 * the data says it is (`data.clock`: the PC's clock and zone), and it can be not known. Everything
 * here takes "not known" (`undefined`) and gives something that is not a wrong time: "" for a clock,
 * "Hello" for a greeting, no end time for the timer. Nothing here reads the system clock.
 */

/** A moment as a clock on the wall shows it, in the zone of whoever said it. Not known is `undefined`. */
export interface WallClock {
  year: number;
  /** 0 for January. */
  month: number;
  day: number;
  /** 0 for Sunday. */
  weekday: number;
  /** 0 to 23. */
  hours: number;
  minutes: number;
}

const MINUTE_MS = 60_000;
/** No zone is further from UTC than these, in minutes. */
const [OFFSET_MIN, OFFSET_MAX] = [-12 * 60, 14 * 60];
/** The last moment a date can hold. */
const LAST_MS = 8.64e15;

/** What `value` says the time is, or undefined when it says nothing that can be a time. Both parts are needed: a moment with no zone is no time of day. */
export function readingOf(value: unknown): ClockReading | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { epochMs, utcOffsetMin } = value as Partial<ClockReading>;
  if (typeof epochMs !== "number" || !(epochMs > 0 && epochMs <= LAST_MS)) return undefined;
  if (typeof utcOffsetMin !== "number" || !Number.isInteger(utcOffsetMin) || utcOffsetMin < OFFSET_MIN || utcOffsetMin > OFFSET_MAX) return undefined;
  return { epochMs, utcOffsetMin };
}

/** The same source `laterMs` on: what it says once that much time has passed. */
export function movedOn(source: ClockReading | undefined, laterMs: number): ClockReading | undefined {
  const known = readingOf(source);
  return known && readingOf({ ...known, epochMs: known.epochMs + (Number.isFinite(laterMs) ? laterMs : 0) });
}

/**
 * What the clock on the wall shows `laterMs` after `source` was said, in the zone it was said in.
 * Undefined when the time is not known. The zone of the machine this runs on plays no part.
 */
export function wallClock(source: ClockReading | undefined, laterMs = 0): WallClock | undefined {
  const at = movedOn(source, laterMs);
  if (!at) return undefined;
  const shown = new Date(at.epochMs + at.utcOffsetMin * MINUTE_MS);
  if (Number.isNaN(shown.getTime())) return undefined;
  return {
    year: shown.getUTCFullYear(),
    month: shown.getUTCMonth(),
    day: shown.getUTCDate(),
    weekday: shown.getUTCDay(),
    hours: shown.getUTCHours(),
    minutes: shown.getUTCMinutes(),
  };
}

/** How long until the wall clock of `source`, `laterMs` on, shows its next minute. */
export function msToNextMinute(source: ClockReading, laterMs: number): number {
  const shown = source.epochMs + source.utcOffsetMin * MINUTE_MS + laterMs;
  return MINUTE_MS - (((shown % MINUTE_MS) + MINUTE_MS) % MINUTE_MS);
}

const whole = (value: number | undefined, low: number, high: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= low && value <= high;

/** A clock time as every screen writes it: "2:32 PM". "" when the time is not known. */
export function clockTime(now: WallClock | undefined): string {
  if (!now || !whole(now.hours, 0, 23) || !whole(now.minutes, 0, 59)) return "";
  const { hours, minutes } = now;
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A date as the PC-off screen writes it: "Wednesday, December 23". "" when it is not known. */
export function dateLine(now: WallClock | undefined): string {
  const [day, month] = [DAYS[now?.weekday ?? -1], MONTHS[now?.month ?? -1]];
  return now && day && month && whole(now.day, 1, 31) ? `${day}, ${month} ${now.day}` : "";
}

/** What the Deck greets with at this time of day: "Good afternoon". "Hello" when the time is not known. */
export function greetingAt(now: WallClock | undefined): string {
  if (!now || !whole(now.hours, 0, 23)) return HELLO;
  const { hours } = now;
  if (hours >= 5 && hours < 12) return "Good morning";
  return hours >= 12 && hours < 18 ? "Good afternoon" : "Good evening";
}

/** True when it is dark outside. Never when the time is not known: the room is then drawn by day. */
export const isNightAt = (now: WallClock | undefined): boolean => now !== undefined && whole(now.hours, 0, 23) && (now.hours >= 19 || now.hours < 6);

/** The clock time `leftSec` after `source`, as the timer's end is written: "3:10 PM". "" when the time is not known. */
export function endTime(source: ClockReading | undefined, leftSec: number): string {
  return clockTime(wallClock(source, (Number.isFinite(leftSec) ? Math.max(0, leftSec) : 0) * 1000));
}

/**
 * The data as it may be shown at the time `now`: the greeting is the one for this time of day, and
 * with the time not known the timer says no end time, because whoever worked one out had no clock to
 * go by. The app does this once for every screen, so no look decides it. The same object when nothing changes.
 */
export function atTimeOfDay(data: SampleData, now: WallClock | undefined): SampleData {
  const greeting = greetingAt(now);
  const endsAt = now ? data.pomodoro.endsAt : "";
  if (greeting === data.deck.greeting && endsAt === data.pomodoro.endsAt) return data;
  return { ...data, pomodoro: { ...data.pomodoro, endsAt }, deck: { ...data.deck, greeting } };
}
