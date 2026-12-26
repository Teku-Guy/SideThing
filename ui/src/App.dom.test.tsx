// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { SAMPLE } from "./data/sample";
import { loadSettings, saveSettings } from "./settings";

/** The whole app, to check that it tells a hold what is in front and that waking touches nothing. */
const open = (query: string, on = "deck", buddies = "off") => {
  history.replaceState(null, "", `/?${query}&look=green-room&screen=${on}&buddyShows=${buddies}`);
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
// The hold card fades out for a moment after it is let go: one that is leaving no longer counts.
const overlay = () => {
  const card = screen.queryByText("Let go to cancel");
  return card?.closest("[data-leaving]") ? null : card;
};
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
    // The page's own tick ends the phase, with no input at all.
    // The screen is not drawn under a cover, so each cover is put away before the tile is looked at.
    ["a phase that ends", "left=1", () => wait(600), () => { wait(1000); key("Escape"); }],
    ["the always-on display", "idle=1", () => wait(600), () => key("4")],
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

  it("stays up over a changeover, and says it itself", () => {
    open("idle=1&left=3", "now");
    wait(1600);
    const display = () => screen.getByLabelText("Always-on display").textContent;
    expect(display()).toContain("Work · Round 1");
    wait(1600);
    expect(display()).toContain("Break time · 10 min");
    expect(document.querySelector('[data-moment="turn"]')).toBeNull();
    wait(6000);
    expect(display()).toContain("Break · Round 1");
  });
});

/** What the stage says of itself, and whether something with this text is up. */
const stage = () => document.querySelector("[data-stage]")!;
const peek = () => screen.queryByRole("status", { name: /^Peek at/ });
const settingsPage = () => screen.queryByRole("dialog", { name: "Settings" });
const playing = () => screen.queryByRole("button", { name: /^Pause/ }) !== null;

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

describe("a peek", () => {
  const hold = (button: string) => {
    fireEvent.keyDown(window, { key: button });
    wait(400);
  };

  it("shows while a top button is held and goes when it is let go; a tap switches screen", () => {
    open("", "now");
    hold("3");
    expect(peek()).not.toBeNull();
    fireEvent.keyUp(window, { key: "3" });
    expect(peek()).toBeNull();
    expect(stage().getAttribute("data-screen")).toBe("now");
    fireEvent.keyDown(window, { key: "3" });
    wait(200);
    expect(peek()).toBeNull();
    fireEvent.keyUp(window, { key: "3" });
    expect(stage().getAttribute("data-screen")).toBe("stats");
  });

  it("lets no press, turn or swipe through, and has something over the whole screen to catch taps", () => {
    open("", "now");
    const before = document.querySelector("main")!.textContent;
    expect(before).toContain("60%");
    hold("3");
    key("Enter");
    key("ArrowRight");
    expect(document.querySelector("main")!.textContent).toBe(before);
    const at = { pointerId: 9, button: 0, isPrimary: true, clientY: 200 };
    fireEvent.pointerDown(document.body, { ...at, clientX: 500 });
    fireEvent.pointerUp(document.body, { ...at, clientX: 200 });
    expect(document.querySelector("[data-volume]")).toBeNull();
    expect(document.querySelector("[data-peek-catcher]")!.className).toContain("inset-0");
    expect(document.querySelector("[data-peek-catcher]")!.className).not.toContain("pointer-events-none");
    fireEvent.keyUp(window, { key: "3" });
    expect(stage().getAttribute("data-screen")).toBe("now");
    expect(playing()).toBe(true);
  });

  it("goes to the last button when the finger rolls from one to the next", () => {
    open("", "now");
    fireEvent.keyDown(window, { key: "2" });
    fireEvent.keyDown(window, { key: "3" });
    fireEvent.keyUp(window, { key: "2" });
    fireEvent.keyUp(window, { key: "3" });
    expect(stage().getAttribute("data-screen")).toBe("stats");
  });
});

describe("a press of the dial", () => {
  it("is spent once something else is in front", () => {
    open("", "pomodoro");
    fireEvent.keyDown(window, { key: "Enter" });
    key("1");
    fireEvent.keyUp(window, { key: "Enter" });
    expect(playing()).toBe(true);
    // Settings came up half way into a hold: it stays on its list.
    fireEvent.keyDown(window, { key: "Enter" });
    wait(300);
    key("m");
    wait(600);
    fireEvent.keyUp(window, { key: "Enter" });
    expect(screen.queryByText(/^Settings ›/)).toBeNull();
    expect(settingsPage()).not.toBeNull();
  });

  it("does nothing as the second half of a double press on the Deck", () => {
    open("");
    key("Enter");
    wait(150);
    key("Enter");
    expect(document.querySelectorAll("[data-focus]")).toHaveLength(1);
    expect(document.querySelector("main")!.textContent).not.toMatch(/Working/);
    wait(500);
    key("Enter");
    expect(document.querySelector("main")!.textContent).toMatch(/Working/);
  });

  it("says on Stats what it did to the music, on a look that does not show it there", () => {
    open("look=vinyl", "stats");
    key("Enter");
    // One press waits to see whether another follows.
    expect(screen.queryByText(/^Paused · /)).toBeNull();
    wait(400);
    expect(screen.queryByText(/^Paused · /)).not.toBeNull();
    wait(1300);
    expect(screen.queryByText(/^Paused · /)).toBeNull();
  });

  it("goes to the next track on two presses and to the one before on three, and neither pauses", () => {
    open("", "now-playing");
    const title = () => document.querySelector("main h1, main h2")?.textContent ?? "";
    const first = title();
    expect(first).not.toBe("");
    key("Enter");
    wait(150);
    key("Enter");
    expect(title()).toBe(first);
    wait(400);
    const second = title();
    expect(second).not.toBe(first);
    expect(playing()).toBe(true);

    key("Enter");
    wait(150);
    key("Enter");
    wait(150);
    key("Enter");
    wait(400);
    expect(title()).toBe(first);
    expect(playing()).toBe(true);
  });
});

it("a double tap on Skip skips one phase", () => {
  open("pomo=work", "pomodoro");
  fireEvent.click(tile(/^Skip/));
  wait(150);
  fireEvent.click(tile(/^Skip/));
  expect(document.querySelector("main")!.textContent).toMatch(/Break[\s\S]*Round 1/);
  wait(500);
  fireEvent.click(tile(/^Skip/));
  expect(document.querySelector("main")!.textContent).toMatch(/Work[\s\S]*Round 1/);
});

it("a tap on the small buddy opens its home", () => {
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve() } });
  open("", "now", "on");
  wait(100);
  fireEvent.click(screen.getByRole("button", { name: "Buddy" }));
  wait(200);
  expect(screen.queryByRole("region", { name: "Buddy home" })).not.toBeNull();
  Reflect.deleteProperty(document, "fonts");
  Reflect.deleteProperty(Range.prototype, "getClientRects");
});

it("half brightness darkens the screen, but not the always-on display", () => {
  saveSettings({ ...loadSettings(), brightness: 50 });
  open("idle=1", "now");
  expect(document.querySelector("[data-dim]")).not.toBeNull();
  wait(1600);
  expect(screen.queryByLabelText("Always-on display")).not.toBeNull();
  expect(document.querySelector("[data-dim]")).toBeNull();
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

describe("how the link stands", () => {
  const main = () => document.querySelector("main")!.textContent;
  it("is written as it is, and the PC is off only when it is", () => {
    open("link=unreachable", "stats");
    expect(main()).toContain("Desktop is offline");
    cleanup();
    open("link=attention&reason=not_paired", "now");
    expect(main()).toContain("Not paired with this PC");
    expect(main()).not.toContain("asleep");
    cleanup();
    open("pc=off", "now");
    expect(main()).toContain("Desktop is asleep or off");
  });

  it("before there is a result says Connecting, and the timer goes on", () => {
    open("link=connecting&pomo=work", "now");
    expect(main()).toContain("Connecting…");
    expect(main()).not.toMatch(/asleep|offline/);
    key("2");
    expect(screen.queryByRole("button", { name: "Pause" })).not.toBeNull();
  });

  it("the always-on display says it too", () => {
    open("link=unreachable&idle=1", "now");
    wait(1600);
    expect(screen.getByLabelText("Always-on display").textContent).toContain("Desktop is offline");
  });

  it("readings that stopped coming say since when, on Stats and with the PC off", () => {
    open("stale=180", "stats");
    expect(main()).toContain("Last seen 3 min ago");
    cleanup();
    open("stale=180&pc=off", "stats");
    expect(main()).toContain("Last seen 3 min ago");
  });
});

it("a skip says for five seconds that Back undoes it", () => {
  open("pomo=work", "pomodoro");
  fireEvent.click(tile(/^Skip/));
  expect(screen.queryByText("Back to undo")).not.toBeNull();
  wait(5100);
  expect(screen.queryByText("Back to undo")).toBeNull();
});

it("a short press of the dial on a tile that asks for a hold makes it say so", () => {
  open("focus=7");
  const note = () => tile(/^Shut down/).innerHTML;
  const before = note();
  key("Enter");
  expect(note()).not.toBe(before);
  wait(1100);
  expect(note()).toBe(before);
});

it("a volume nobody reported is not written as 0 while the dial turns it", () => {
  open("volume=unknown&moment=vol", "now");
  key("ArrowRight");
  expect(document.querySelector("[data-volume]")!.textContent).toContain("–");
  expect(document.body.textContent).not.toMatch(/(^|\D)0%/);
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
    const volume = () => Number(document.body.textContent?.match(/(\d+)%Desktop speakers/)?.[1]);
    const before = volume();
    fireEvent.wheel(window, { deltaX: 100 });
    expect(volume()).toBe(before + 5);
  });

  it("a screen that a swipe brought slides in, and one that a button brought does not", () => {
    open("", "now");
    const slide = () => document.querySelector("main")?.getAttribute("data-slide");
    expect(slide()).toBeNull();
    swipeLeft();
    expect(slide()).toBe("left-1");
    // The screen that was left is drawn once more, to slide away, and is gone a moment later.
    const leaving = () => document.querySelector("[data-slide-out]");
    expect(leaving()?.getAttribute("data-slide-out")).toBe("left");
    expect(leaving()?.hasAttribute("inert")).toBe(true);
    wait(320);
    expect(leaving()).toBeNull();
    // The next swipe has another name, so the slide runs again.
    swipeLeft();
    expect(slide()).toBe("left-0");
    fireEvent.keyDown(window, { key: "1" });
    fireEvent.keyUp(window, { key: "1" });
    expect(slide()).toBeNull();
    // Coming back by a button to the screen the swipe led to does not slide either.
    fireEvent.keyDown(window, { key: "3" });
    fireEvent.keyUp(window, { key: "3" });
    expect(slide()).toBeNull();
  });

  it("a swipe goes to the next screen, but not under a changeover or the Buddy home", () => {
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
