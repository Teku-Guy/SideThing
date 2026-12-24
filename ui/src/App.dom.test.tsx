// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

/** The whole app, to check that it tells a hold what is in front and that waking touches nothing. */
const open = (query: string) => {
  history.replaceState(null, "", `/?look=green-room&screen=deck&buddyShows=off&${query}`);
  render(<App />);
};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tile = (name: RegExp) => screen.getAllByRole("button", { name })[0]!;
const finger = { pointerId: 5, buttons: 1, isPrimary: true, clientX: 50, clientY: 50 };
const press = () => fireEvent.pointerDown(tile(/^Shut down/), finger);
const key = (name: string) => {
  fireEvent.keyDown(window, { key: name });
  fireEvent.keyUp(window, { key: name });
};
const overlay = () => screen.queryByText("Let go to cancel");
// A tile that ran says "Working…" first and "Done" a moment later: either one means it ran.
const shutDownRan = () => /Working|Done/.test(tile(/^Shut down/).textContent ?? "");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  // jsdom lays nothing out: the stage fills the page, and so does every tile.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 800, 480));
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("holding Shut down", () => {
  it("runs it by touch and by the dial", () => {
    open("");
    press();
    wait(1600);
    expect(shutDownRan()).toBe(true);
    cleanup();
    open("focus=7");
    fireEvent.keyDown(window, { key: "Enter" });
    wait(1600);
    expect(shutDownRan()).toBe(true);
  });

  it.each([
    ["button 1", "", () => key("1"), () => key("4")],
    ["Settings", "", () => key("m"), () => key("m")],
    ["Back", "", () => key("Escape"), () => {}],
    // The page's own tick ends the block, with no input at all.
    ["a block that ends", "left=1", () => wait(600), () => {}],
    ["the always-on display", "idle=1", () => wait(600), () => {}],
  ])("%s ends a hold by touch and one by the dial", (_what, query, happen, back) => {
    for (const start of [press, () => fireEvent.keyDown(window, { key: "Enter" })]) {
      open(`${query}&focus=7`);
      start();
      wait(500);
      expect(overlay()).not.toBeNull();
      happen();
      expect(overlay()).toBeNull();
      wait(2000);
      back();
      expect(shutDownRan()).toBe(false);
      cleanup();
    }
  });

  it("a dial hold that was ended by another screen does nothing there when the dial comes up", () => {
    open("focus=7");
    fireEvent.keyDown(window, { key: "Enter" });
    wait(300);
    key("1");
    fireEvent.keyUp(window, { key: "Enter" });
    expect(screen.queryByRole("button", { name: /^Pause/ })).not.toBeNull();
  });
});

describe("the always-on display", () => {
  const tap = (pointerId: number) => {
    fireEvent.pointerDown(tile(/^Terminal/), { ...finger, pointerId });
    fireEvent.pointerUp(tile(/^Terminal/), { ...finger, pointerId, buttons: 0 });
    fireEvent.click(tile(/^Terminal/));
  };

  it("is woken by a touch that runs no tile, and the next touch runs one", () => {
    open("idle=1");
    wait(1600);
    tap(5);
    expect(tile(/^Terminal/).textContent).not.toMatch(/Working|Done/);
    tap(6);
    expect(tile(/^Terminal/).textContent).toMatch(/Working|Done/);
  });

  it("is not up over the block-done screen, so the first touch there counts", () => {
    open("idle=1&left=1");
    wait(4000);
    const start = screen.getByRole("button", { name: /^Start/ });
    fireEvent.pointerDown(start, finger);
    fireEvent.pointerUp(start, finger);
    fireEvent.click(start);
    expect(screen.queryByRole("button", { name: /^Start/ })).toBeNull();
  });
});
