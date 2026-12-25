// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { AWAKE_MS, STIR_EVERY_MS, STIR_MS } from "../mascots/mood";

/** The buddy on the screens, through the whole app: when it sleeps, stirs, wakes and hops. */
const open = (query: string) => {
  history.replaceState(null, "", `/?look=mono&screen=now&buddyShows=on&${query}`);
  render(<App />);
};
/** Waits, and then a moment more: a change of state is drawn only once its squash is half way. */
const wait = (ms: number) => {
  act(() => vi.advanceTimersByTime(ms));
  act(() => vi.advanceTimersByTime(200));
};
const mascot = () => document.querySelector("[data-buddy] [data-mascot]")!;
const state = () => mascot().getAttribute("data-state");
const touch = () => fireEvent.pointerDown(document.body, { pointerId: 1, isPrimary: true });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve() } });
  // jsdom lays nothing out, so the buddy would find no place to stand.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 800, 480));
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(document, "fonts");
  Reflect.deleteProperty(Range.prototype, "getClientRects");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a buddy left alone", () => {
  it.each(["focus", "quiet"])("in the %s scene is awake for a few minutes, sleeps, and stirs", (scene) => {
    open(`scene=${scene}`);
    wait(AWAKE_MS - 3000);
    expect(state()).toBe("idle");
    wait(4000);
    expect(state()).toBe("nap");
    wait(STIR_EVERY_MS);
    expect(state()).toBe("idle");
    wait(STIR_MS);
    expect(state()).toBe("nap");
  });

  it("dozes after `drowsy` seconds, and an input wakes it with a hop", () => {
    open("scene=focus&drowsy=2");
    wait(1000);
    expect(state()).toBe("idle");
    wait(3000);
    expect(state()).toBe("nap");
    expect(mascot().hasAttribute("data-hop")).toBe(false);
    touch();
    wait(300);
    expect(state()).toBe("idle");
    expect(mascot().hasAttribute("data-hop")).toBe(true);
  });

  it("hops again when it is woken again before the first hop is over", () => {
    // It dozes at the next look, half a second later at most.
    open("scene=focus&drowsy=0.1");
    wait(1000);
    touch();
    wait(50);
    const first = mascot().getAttribute("data-hop");
    wait(500);
    touch();
    wait(50);
    expect(first).not.toBeNull();
    expect(mascot().getAttribute("data-hop")).not.toBeNull();
    expect(mascot().getAttribute("data-hop")).not.toBe(first);
  });

  it("is woken by the touch that wakes the always-on display", () => {
    open("scene=focus&drowsy=1&idle=3");
    wait(4000);
    expect(screen.queryByRole("region", { name: "Always-on display" })).not.toBeNull();
    expect(state()).toBe("nap");
    touch();
    wait(300);
    expect(screen.queryByRole("region", { name: "Always-on display" })).toBeNull();
    expect(state()).toBe("idle");
  });

  it("shows the mood as it is on a frozen page", () => {
    open("scene=quiet&freeze=1");
    expect(state()).toBe("nap");
  });
});

it("says its line about work that just ended on the notice of the changeover", () => {
  open("left=1");
  wait(1200);
  expect(document.querySelector('[data-moment="turn"]')!.textContent).toContain("Nice work!");
});
