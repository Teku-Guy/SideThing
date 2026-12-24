// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { SAMPLE } from "./data/sample";

/** The whole app, to check that it tells a hold what is in front and that waking touches nothing. */
const open = (query: string, on = "deck", buddies = "off") => {
  history.replaceState(null, "", `/?look=green-room&screen=${on}&buddyShows=${buddies}&${query}`);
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
    // Two waits: the screen redraws only between them.
    wait(1500);
    wait(2500);
    const start = screen.getByRole("button", { name: /^Start/ });
    fireEvent.pointerDown(start, finger);
    fireEvent.pointerUp(start, finger);
    fireEvent.click(start);
    expect(screen.queryByRole("button", { name: /^Start/ })).toBeNull();
  });
});

/** What the stage says of itself, and whether something with this text is up. */
const stage = () => document.querySelector("[data-stage]")!;
const blockDone = () => screen.queryByRole("alertdialog");

describe("the block-done screen", () => {
  /** Opens it over the Deck and waits this long after it came up. */
  const end = (ms: number) => {
    open("left=1");
    wait(1200);
    expect(blockDone()).not.toBeNull();
    wait(ms);
  };
  const tapStart = () => {
    const start = screen.getByRole("button", { name: /^Start/ });
    fireEvent.pointerDown(start, finger);
    fireEvent.pointerUp(start, { ...finger, buttons: 0 });
    fireEvent.click(start);
  };

  it.each<[string, () => void]>([
    ["a dial press", () => key("Enter")],
    ["a tap", tapStart],
    ["Back", () => key("Escape")],
  ])("%s does nothing at first, and answers it after 800 ms", (_what, act) => {
    end(300);
    act();
    expect(blockDone()).not.toBeNull();
    wait(600);
    act();
    expect(blockDone()).toBeNull();
  });

  it("a press that began too soon does nothing, however late the dial comes up", () => {
    end(500);
    fireEvent.keyDown(window, { key: "Enter" });
    wait(400);
    fireEvent.keyUp(window, { key: "Enter" });
    expect(blockDone()).not.toBeNull();
  });

  it("a dial press starts the next block and Back puts the timer back to its first", () => {
    end(900);
    key("Enter");
    key("2");
    expect(screen.queryByRole("button", { name: /^Pause the block/ })).not.toBeNull();
    cleanup();
    end(900);
    key("Escape");
    key("2");
    expect(screen.queryByRole("button", { name: /^Start the block/ })).not.toBeNull();
  });

  it("a top button leaves it up", () => {
    end(900);
    key("1");
    expect(blockDone()).not.toBeNull();
  });

  it("a turn changes the volume, which shows above it", () => {
    end(300);
    key("ArrowRight");
    const volume = document.querySelector("[data-volume]")!;
    expect(volume.closest(".z-\\[31\\]")).not.toBeNull();
    expect(blockDone()!.className).toContain("z-30");
  });
});

describe("the dial and a finger", () => {
  const lit = () => document.querySelectorAll("[data-focus]").length;

  it("a press on the Deck with nothing highlighted shows the first tile and leaves the music alone", () => {
    open("");
    key("Enter");
    expect(lit()).toBe(1);
    expect(document.querySelector("[data-focus]")!.textContent).toContain(SAMPLE.deck.tiles[0]!.label);
    key("1");
    expect(screen.queryByRole("button", { name: /^Pause/ })).not.toBeNull();
  });

  it("a touch on a control takes the highlight away", () => {
    open("");
    key("ArrowRight");
    expect(lit()).toBe(1);
    fireEvent.pointerDown(document.querySelector("main")!, finger);
    expect(lit()).toBe(1);
    fireEvent.pointerDown(tile(/^Terminal/), finger);
    expect(lit()).toBe(0);
  });

  it("a touch on another control ends scrubbing", () => {
    open("scrub=1", "now");
    expect(screen.queryByText("Turn to scrub")).not.toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Pause/ }), finger);
    expect(screen.queryByText("Turn to scrub")).toBeNull();
  });
});

it.each(["off", "on"])("the always-on display has the look's dark colours in light mode, with Buddies %s", (buddies) => {
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve() } });
  open("idle=1&mode=light", "now", buddies);
  expect(stage().getAttribute("data-mode")).toBe("light");
  wait(1600);
  const display = screen.getByLabelText("Always-on display");
  expect(display.closest("[data-mode]")!.getAttribute("data-mode")).toBe("dark");
  key("1");
  expect(screen.queryByLabelText("Always-on display")).toBeNull();
  expect(stage().getAttribute("data-mode")).toBe("light");
  Reflect.deleteProperty(document, "fonts");
});

describe("the settings button", () => {
  it("closes Settings and keeps what a row edited in place was changed to", () => {
    open("mode=dark&settings=1");
    key("ArrowRight");
    key("Enter");
    key("ArrowRight");
    expect(stage().getAttribute("data-mode")).toBe("light");
    key("m");
    expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
    expect(stage().getAttribute("data-mode")).toBe("light");
  });
});

describe("what the dial and a finger reach", () => {
  const current = () => screen.getAllByRole("button").find((button) => button.getAttribute("aria-current") === "page")?.textContent;
  const swipeLeft = () => {
    const at = { pointerId: 9, button: 0, isPrimary: true, clientY: 200 };
    fireEvent.pointerDown(document.body, { ...at, clientX: 500 });
    fireEvent.pointerUp(document.body, { ...at, clientX: 200 });
  };

  it("a hold of the dial opens Settings", () => {
    open("", "now");
    fireEvent.keyDown(window, { key: "Enter" });
    wait(599);
    expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
    wait(1);
    expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeNull();
  });

  it("a wheel turned forward is louder, as the right arrow is", () => {
    open("moment=vol", "now");
    const volume = () => Number(document.body.textContent?.match(/(\d+)Desktop speakers/)?.[1]);
    const before = volume();
    fireEvent.wheel(window, { deltaX: 100 });
    expect(volume()).toBe(before + 5);
  });

  it("a swipe goes to the next screen, but not under the block-done screen or the Buddy home", () => {
    open("", "now");
    const first = current();
    swipeLeft();
    expect(current()).not.toBe(first);
    cleanup();
    for (const over of ["moment=done", "moment=home"]) {
      open(over, "now", "on");
      const before = current();
      swipeLeft();
      expect(current()).toBe(before);
      cleanup();
    }
  });
});
