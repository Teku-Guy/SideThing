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

it("the dial sets the length, starts, selects Reset, and sets the length again", () => {
  history.replaceState(null, "", "/?look=mono&screen=pomodoro&buddyShows=off");
  render(<App />);
  key("ArrowLeft");
  expect(shown()).toEqual([2262, true, 2, false]);
  key("Enter");
  expect(shown()).toEqual([3000, false, null, true]);
  for (let i = 0; i < 3; i++) key("ArrowRight");
  expect(shown()).toEqual([3900, false, null, true]);
  key("Enter");
  act(() => vi.advanceTimersByTime(5000));
  expect(shown()).toEqual([3895, true, null, false]);
  key("ArrowRight");
  expect(shown()).toEqual([3895, true, 0, false]);
});
