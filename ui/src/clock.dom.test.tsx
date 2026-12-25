// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

/**
 * The time of day through the whole app: with none known, nothing shows one, and with one known,
 * every place shows the same. The device's clock after power-up is a date in 2024, earlier than any build.
 */
const BUILT = Date.UTC(2026, 11, 25, 10, 0);
const DEVICE_CLOCK = Date.UTC(2024, 0, 1, 0, 3);
/** A quarter past nine in the morning, in whatever zone the test runs in. */
const MORNING = new Date(2027, 0, 5, 9, 15, 0).getTime();

const open = (query: string, look = "green-room") => {
  history.replaceState(null, "", `/?look=${look}&${query}`);
  return render(<App />);
};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const words = () => document.body.textContent ?? "";
/** Any time of day, as every screen writes it. The timer's "37:42" is none. */
const A_TIME = /\d{1,2}:\d{2}\s?[AP]M/;
const A_DATE = /(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day, /;
const clocks = () => [...document.querySelectorAll("[data-clock]")].map((one) => one.textContent);

/** Every place a time of day is drawn: its address, and what must still be there without a clock. */
const PLACES: [name: string, query: string, stays: RegExp][] = [
  ["the always-on display", "screen=now&buddyShows=off&moment=glance", /Night Drive/],
  ["the always-on display with a timer", "screen=now&buddyShows=off&moment=glance&pomo=work", /Work · Round 1.*36:\d\d/],
  ["the always-on display with a buddy", "screen=now&buddyShows=on&moment=aod&pomo=work", /Work · Round 1 · 36:\d\d/],
  ["the buddy home", "screen=now&buddyShows=on&moment=home&pomo=work", /Work · Round 1.*36:\d\d/],
  ["PC off", "screen=now&buddyShows=off&pc=off&pomo=work", /Work · Round 1.*36:\d\d.*is asleep or off/],
  ["PC not reached", "screen=stats&buddyShows=off&link=unreachable", /is offline/],
  ["connecting", "screen=now&buddyShows=off&link=connecting", /Connecting/],
  ["the timer", "screen=pomodoro&buddyShows=off&pomo=work", /Running/],
  ["the Deck", "screen=deck&buddyShows=off", /Hello/],
];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal("__BUILD_TIME__", BUILT);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("with the time not known", () => {
  it.each(PLACES)("%s shows no time of day, and keeps the rest", (_name, query, stays) => {
    for (const how of ["", "&clock=unknown"]) {
      // Once as on the device, whose clock cannot be believed, and once because the address says so.
      vi.setSystemTime(how ? MORNING : DEVICE_CLOCK);
      open(query + how);
      // Time goes on, and still nobody knows which.
      wait(61_000);
      expect([how, words()]).not.toEqual([how, expect.stringMatching(A_TIME)]);
      expect(words()).not.toMatch(A_DATE);
      expect(words()).not.toMatch(/Ends|Good (morning|afternoon|evening)|2024|January/);
      expect(clocks()).toEqual([]);
      expect(words().replace(/\s+/g, " ")).toMatch(stays);
      cleanup();
    }
  });

  it("the timer still counts down, and still says nothing of its end after a pause and a skip", () => {
    vi.setSystemTime(DEVICE_CLOCK);
    open("screen=pomodoro&buddyShows=off");
    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.keyUp(window, { key: "Enter" });
    expect(words()).toMatch(/Running/);
    wait(5_000);
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("24 minutes 55 seconds left");
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(words()).toMatch(/Paused/);
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    fireEvent.click(screen.getByRole("button", { name: /Skip/ }));
    wait(1_000);
    expect(words()).toMatch(/Running/);
    expect(words()).not.toMatch(/Ends/);
    expect(words()).not.toMatch(A_TIME);
  });

  it.each(["green-room", "mono", "vinyl", "bento", "canvas", "aurora", "car-mode", "liquid"])("%s says Running where it would say when the phase ends", (look) => {
    vi.setSystemTime(DEVICE_CLOCK);
    open("screen=pomodoro&buddyShows=off&pomo=work", look);
    expect(words()).toMatch(/Running/);
    expect(words()).not.toMatch(/Ends/);
    expect(words()).not.toMatch(A_TIME);
  });
});

describe("with the time known", () => {
  beforeEach(() => vi.setSystemTime(MORNING));

  it.each([
    ["the always-on display", "screen=now&buddyShows=off&moment=glance", /9:15 AM/],
    ["the always-on display with a timer", "screen=now&buddyShows=off&moment=glance&pomo=work", /9:15 AM/],
    ["the always-on display with a buddy", "screen=now&buddyShows=on&moment=aod", /9:15 AM/],
    ["the buddy home", "screen=now&buddyShows=on&moment=home", /9:15 AM/],
    ["PC off", "screen=now&buddyShows=off&pc=off", /Tuesday, January 5.*9:15\s?AM/],
    ["the timer", "screen=pomodoro&buddyShows=off&pomo=work", /Ends 9:52 AM/],
    ["the Deck", "screen=deck&buddyShows=off", /Good morning/],
  ])("%s shows it", (_name, query, shows) => {
    open(query);
    expect(words().replace(/\s+/g, " ")).toMatch(shows);
  });

  it("every clock moves on with the minute", () => {
    open("screen=now&buddyShows=off&pc=off");
    expect(clocks()).toEqual(["9:15AM"]);
    wait(59_000);
    expect(clocks()).toEqual(["9:15AM"]);
    wait(1_100);
    expect(clocks()).toEqual(["9:16AM"]);
  });

  it("follows the browser's clock when that is set, as it will follow the PC's", () => {
    open("screen=now&buddyShows=off&pc=off");
    vi.setSystemTime(MORNING + 3 * 3_600_000);
    wait(1_100);
    // The jump also looks like hours left alone, so the always-on display may be up as well: it says the same.
    expect([...new Set(clocks().map((time) => time?.replace(" ", "")))]).toEqual(["12:15PM"]);
    // Set to a time that cannot be: better no clock than that one.
    vi.setSystemTime(DEVICE_CLOCK);
    wait(1_100);
    expect(clocks()).toEqual([]);
    expect(words()).not.toMatch(A_TIME);
  });

  it("says anew when the phase ends once the clock was set", () => {
    open("screen=pomodoro&buddyShows=off&pomo=work");
    expect(words()).toMatch(/Ends 9:52 AM/);
    vi.setSystemTime(MORNING + 3 * 3_600_000);
    wait(1_100);
    expect(words()).toMatch(/Ends 12:52 PM/);
    // Only the time of day changed: the three hours did not run off the timer.
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("37 minutes 41 seconds left");
  });

  it("a time that comes with the data takes the place of the browser's, everywhere", () => {
    for (const [query, shows] of [
      ["screen=now&buddyShows=off&pc=off", /9:40\s?PM/],
      ["screen=now&buddyShows=off&moment=glance", /9:40 PM/],
      ["screen=now&buddyShows=on&moment=home", /9:40 PM/],
      ["screen=deck&buddyShows=off", /Good evening/],
      ["screen=pomodoro&buddyShows=off&pomo=work", /Ends 10:17 PM/],
    ] as const) {
      open(`${query}&clock=21:40`);
      expect(words()).toMatch(shows);
      expect(words()).not.toMatch(/9:15|9:52|Good morning/);
      wait(60_100);
      expect(words()).not.toMatch(/9:16/);
      cleanup();
    }
    // Also where the browser's own clock is not believed.
    vi.setSystemTime(DEVICE_CLOCK);
    open("screen=now&buddyShows=off&pc=off&clock=21:40");
    expect(clocks()).toEqual(["9:40PM"]);
    wait(60_100);
    expect(clocks()).toEqual(["9:41PM"]);
  });
});

describe("a frozen page", () => {
  it("shows the same moment whatever the clock of the machine says", () => {
    for (const system of [MORNING, DEVICE_CLOCK]) {
      vi.setSystemTime(system);
      open("screen=now&buddyShows=off&pc=off&freeze=1");
      expect(words()).toMatch(/Wednesday, December 23/);
      expect(clocks()).toEqual(["2:32PM"]);
      wait(120_000);
      expect(clocks()).toEqual(["2:32PM"]);
      cleanup();
      open("screen=pomodoro&buddyShows=off&freeze=1");
      expect(words()).toMatch(/Ends 3:10 PM/);
      cleanup();
      open("screen=deck&buddyShows=off&freeze=1");
      expect(words()).toMatch(/Good afternoon/);
      cleanup();
      open("screen=now&buddyShows=off&moment=glance&freeze=1");
      expect(clocks()).toEqual(["2:32 PM"]);
      cleanup();
    }
  });

  it("can be pictured with no time, and with another", () => {
    vi.setSystemTime(MORNING);
    open("screen=pomodoro&buddyShows=off&freeze=1&clock=unknown");
    expect(words()).toMatch(/Running/);
    expect(words()).not.toMatch(/Ends/);
    cleanup();
    open("screen=now&buddyShows=off&pc=off&freeze=1&clock=unknown");
    expect(clocks()).toEqual([]);
    expect(words()).not.toMatch(A_DATE);
    cleanup();
    open("screen=pomodoro&buddyShows=off&freeze=1&clock=07:05");
    expect(words()).toMatch(/Ends 7:42 AM/);
  });
});
