// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import * as mono from "./looks/mono";
import type { ScreenProps } from "./looks/registry";

/** A bare screen in place of the look's own, so this checks the app's wiring and not a layout. */
vi.mock("./looks/mono", async (original) => ({
  ...(await original<typeof mono>()),
  Backdrop: undefined,
  Pomodoro: ({ pomodoro, focus }: ScreenProps) => (
    <output data-testid="timer">{JSON.stringify([pomodoro.leftSec, pomodoro.running, focus?.index, focus?.setting])}</output>
  ),
  Deck: ({ focus }: ScreenProps) => <output data-testid="deck">{String(focus?.tooShort)}</output>,
}));

const key = (name: string) => {
  fireEvent.keyDown(window, { key: name });
  fireEvent.keyUp(window, { key: name });
};
const shown = () => {
  const [left, ...rest] = JSON.parse(screen.getByTestId("timer").textContent!) as [number, boolean, number | null, boolean];
  return [Math.round(left), ...rest];
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("a double press on Skip skips once and starts nothing, and Back within five seconds undoes it", () => {
  history.replaceState(null, "", "/?look=mono&screen=pomodoro&buddyShows=off&focus=1");
  render(<App />);
  key("Enter");
  act(() => vi.advanceTimersByTime(150));
  key("Enter");
  expect(shown()).toEqual([600, false, null, true]);
  act(() => vi.advanceTimersByTime(3000));
  key("Escape");
  // Exactly what was left when it was skipped, and running again.
  expect(shown().slice(0, 2)).toEqual([2262, true]);
});

it("a short press on a tile that needs a hold is told to the screen for a second", () => {
  history.replaceState(null, "", "/?look=mono&screen=deck&buddyShows=off&focus=7");
  render(<App />);
  const said = () => screen.getByTestId("deck").textContent;
  expect(said()).toBe("false");
  key("Enter");
  expect(said()).toBe("true");
  act(() => vi.advanceTimersByTime(1000));
  expect(said()).toBe("false");
});

it("five seconds after a reset Back undoes nothing", () => {
  history.replaceState(null, "", "/?look=mono&screen=pomodoro&buddyShows=off&focus=2");
  render(<App />);
  key("Enter");
  act(() => vi.advanceTimersByTime(4900));
  expect(shown()).toEqual([3000, false, null, true]);
  act(() => vi.advanceTimersByTime(100));
  key("Escape");
  expect(shown()).toEqual([3000, false, null, true]);
});

it("the dial sets the length, starts, selects Reset, and sets the length again", () => {
  history.replaceState(null, "", "/?look=mono&screen=pomodoro&buddyShows=off");
  render(<App />);
  key("ArrowLeft");
  expect(shown()).toEqual([2262, true, 2, false]);
  key("Enter");
  expect(shown()).toEqual([3000, false, null, true]);
  act(() => vi.advanceTimersByTime(1000));
  for (let i = 0; i < 3; i++) key("ArrowRight");
  expect(shown()).toEqual([3900, false, null, true]);
  key("Enter");
  act(() => vi.advanceTimersByTime(5000));
  expect(shown()).toEqual([3895, true, null, false]);
  key("ArrowRight");
  expect(shown()).toEqual([3895, true, 0, false]);
});
