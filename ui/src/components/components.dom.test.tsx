// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DeckTile as Tile } from "../data/types";
import { SAMPLE } from "../data/sample";
import { DEFAULTS } from "../settings";
import { holdProps } from "../moments/holdProps";
import { CoverArt } from "./CoverArt";
import { DeckTile } from "./DeckTile";
import { ErrorBoundary } from "./ErrorBoundary";
import { KeyProbe } from "./KeyProbe";
import { MiniPlayer } from "./MiniPlayer";
import { ProgressBar } from "./ProgressBar";
import { ScrubZone } from "./ScrubZone";
import { Sparkline } from "./Sparkline";
import { Stage } from "./Stage";

let under: Element[] = [];
beforeEach(() => {
  under = [];
  document.elementsFromPoint = () => under;
  Element.prototype.setPointerCapture = () => {};
});
afterEach(cleanup);

/** A bar 200 px wide from x = 100, with its zone and a volume beside it. */
function zone(props: { positionSec?: number; durationSec?: number }) {
  const actions = { scrubStart: vi.fn(), seekBy: vi.fn() };
  render(
    <div>
      <ProgressBar value={0.5} label="Track position" />
      <div>
        <i data-testid="volume" data-not-scrub />
        <ScrubZone actions={actions} className="" {...props} />
      </div>
    </div>,
  );
  screen.getByRole("progressbar").getBoundingClientRect = () => ({ left: 100, width: 200 }) as DOMRect;
  return { ...actions, button: screen.getByRole("button") };
}
const at = (clientX: number) => ({ clientX, clientY: 5, pointerId: 1, button: 0 });

it("a tap seeks to its place, and a drag goes on from there before any redraw", () => {
  const { button, seekBy, scrubStart } = zone({ positionSec: 50, durationSec: 100 });
  fireEvent.pointerDown(button, at(250));
  fireEvent.pointerMove(button, at(270));
  fireEvent.pointerMove(button, at(900));
  fireEvent.pointerUp(button, at(900));
  fireEvent.pointerMove(button, at(100));
  expect(seekBy.mock.calls.map(([sec]) => Math.round(sec))).toEqual([25, 10, 15]);
  expect(scrubStart).toHaveBeenCalled();
});

it("without a place and a length a tap only hands the dial the track", () => {
  const { button, seekBy, scrubStart } = zone({});
  fireEvent.pointerDown(button, at(250));
  fireEvent.click(button, { detail: 1 });
  expect(seekBy).not.toHaveBeenCalled();
  expect(scrubStart).toHaveBeenCalledTimes(1);
});

it("does nothing for a live stream, or on what is marked to be left alone", () => {
  const live = zone({ positionSec: 5, durationSec: 0 });
  fireEvent.pointerDown(live.button, at(250));
  fireEvent.click(live.button, { detail: 1 });
  expect(live.seekBy).not.toHaveBeenCalled();
  expect(live.scrubStart).not.toHaveBeenCalled();
  cleanup();
  const { button, seekBy, scrubStart } = zone({ positionSec: 50, durationSec: 100 });
  under = [button, screen.getByTestId("volume")];
  fireEvent.pointerDown(button, at(250));
  fireEvent.click(button, { detail: 1 });
  expect(seekBy).not.toHaveBeenCalled();
  expect(scrubStart).not.toHaveBeenCalled();
});

it("the mini player says when nothing plays or the PC is away, and then has nothing to press", () => {
  const { rerender } = render(<MiniPlayer media={{ ...SAMPLE.media, title: "" }} onOpen={() => {}} />);
  expect(screen.getByRole("group").textContent).toBe("Nothing playing");
  rerender(<MiniPlayer media={SAMPLE.media} away="Desktop is offline" onOpen={() => {}} />);
  expect(screen.getByRole("group").textContent).toBe("Desktop is offline");
  expect(screen.queryByRole("button")).toBeNull();
});

it("the mini player opens Now playing from its cover and title", () => {
  const onOpen = vi.fn();
  render(<MiniPlayer media={{ ...SAMPLE.media, playing: false }} onOpen={onOpen} />);
  fireEvent.click(screen.getByRole("button", { name: /Open Now playing/ }));
  expect(onOpen).toHaveBeenCalledOnce();
  expect(document.querySelector("[data-playing-bars]")).toBeNull();
});

it("a tile that failed says so in the warning colour, not the raw result", () => {
  const tile = { id: "a", label: "Record", icon: "rec", result: "exit 1", status: "failed" } as Tile;
  render(<DeckTile tile={tile} index={0} />);
  expect(screen.getByText("Didn't work").parentElement!.className).toContain("text-warn");
  expect(screen.queryByText("exit 1")).toBeNull();
});

it("why a tile failed is written only where all of it can be read", () => {
  const note = (label: string, message: string) => {
    const tile = { id: "a", label, icon: "rec", status: "failed", message } as Tile;
    const { container, unmount } = render(<DeckTile tile={tile} index={0} />);
    const text = container.querySelector(".text-warn")!.textContent;
    unmount();
    return text;
  };
  expect(note("Terminal", "The PC did not answer")).toBe("The PC did not answer");
  // Two lines of name leave one line for the reason.
  expect(note("Mute Discord", "The PC did not answer")).toBe("Didn't work");
  expect(note("Mute Discord", "No mic")).toBe("No mic");
  expect(note("Terminal", "Authentication failed")).toBe("Didn't work");
});

it.each([
  ["round one screen", "now green-room", "Something went wrong on this screen", "Press any button to try again, or open another screen."],
  ["round the whole app", undefined, "Something went wrong", "Press any button to try again."],
])("a fault %s says what is true, and any button or tap tries again", (_where, resetKey, title, line) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const swallow = (event: ErrorEvent) => event.preventDefault();
  window.addEventListener("error", swallow);
  let broken = true;
  const Part = () => {
    if (broken) throw new Error("no");
    return <p>fine</p>;
  };
  for (const again of [() => fireEvent.keyDown(window, { key: "Escape" }), () => fireEvent.pointerDown(document.body)]) {
    broken = true;
    render(<ErrorBoundary resetKey={resetKey}><Part /></ErrorBoundary>);
    expect(screen.getByRole("alert").textContent).toBe(title + line);
    // Still broken: it says so again.
    again();
    screen.getByRole("alert");
    broken = false;
    again();
    screen.getByText("fine");
    cleanup();
  }
  window.removeEventListener("error", swallow);
  vi.restoreAllMocks();
});

it("a bar holds an odd value to its ends", () => {
  const { rerender } = render(<ProgressBar label="x" value={Number.NaN} />);
  const now = () => screen.getByRole("progressbar").getAttribute("aria-valuenow");
  expect(now()).toBe("0");
  rerender(<ProgressBar label="x" value={-1} />);
  expect(now()).toBe("0");
  rerender(<ProgressBar label="x" value={7} />);
  expect(now()).toBe("100");
});

it("the filled part of a bar is never wider than the bar, whatever it is given", () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -3, 0, 0.5, 1, 9, undefined as unknown as number]) {
    const { container, unmount } = render(<ProgressBar label="x" value={value} knob />);
    const width = Number.parseFloat(container.querySelector<HTMLElement>("[style]")!.style.width);
    expect(width).toBeGreaterThanOrEqual(0);
    expect(width).toBeLessThanOrEqual(100);
    unmount();
  }
});

it("a sparkline of too few readings draws an empty box, and odd ones stay inside it", () => {
  for (const history of [[], [40], [Number.NaN, 40], null as unknown as number[]]) {
    const { container, unmount } = render(<Sparkline history={history} />);
    expect(container.querySelector("svg")).not.toBeNull();
    expect(container.querySelector("polyline")).toBeNull();
    unmount();
  }
  const { container } = render(<Sparkline history={[-50, Number.NaN, 500, Number.POSITIVE_INFINITY, 30]} />);
  const points = container.querySelector("polyline")!.getAttribute("points")!.split(" ").map((point) => point.split(",").map(Number));
  expect(points).toHaveLength(3);
  for (const [x, y] of points) {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(100);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(60);
  }
});

it("the cover is decoration, in the size it is given", () => {
  const { container } = render(<CoverArt className="size-10" />);
  expect(container.firstElementChild!.getAttribute("aria-hidden")).toBe("true");
  expect(container.firstElementChild!.className).toBe("size-10");
});

it("the cover shows the player's picture over the drawn one, which stays for when it does not load", () => {
  const { container } = render(<CoverArt className="size-10" art="/art/00112233aabbccdd" />);
  const cover = container.firstElementChild as HTMLElement;
  expect(cover.className).toBe("size-10");
  expect(cover.style.backgroundImage).toBe('url("/art/00112233aabbccdd"), var(--st-cover)');
});

it("a tile draws the line under its name only when there is something to say", () => {
  const tile = { id: "a", label: "Record", icon: "rec" } as Tile;
  const { rerender } = render(<DeckTile tile={tile} index={0} />);
  const beside = () => screen.getByText("Record").parentElement!.children.length;
  expect(beside()).toBe(1);
  rerender(<DeckTile tile={{ ...tile, status: "ok" }} index={0} />);
  expect(beside()).toBe(2);
});

it("a tile that is held keeps sideways strokes to itself, and others do not", () => {
  const actions = { holdStart: vi.fn(), holdEnd: vi.fn() };
  const tile = { id: "a", label: "Sleep", icon: "moon", hold: true } as Tile;
  const { rerender } = render(<DeckTile tile={tile} index={0} hold={holdProps(tile, actions)} />);
  expect(screen.getByRole("button").closest("[data-no-swipe]")).not.toBeNull();
  const plain = { ...tile, hold: false };
  rerender(<DeckTile tile={plain} index={0} hold={holdProps(plain, actions)} />);
  expect(screen.getByRole("button").closest("[data-no-swipe]")).toBeNull();
});

it("the mini player has a volume to touch only when it is given the actions", () => {
  const { rerender } = render(<MiniPlayer media={SAMPLE.media} />);
  expect(screen.queryByRole("group", { name: "Volume" })).toBeNull();
  const volumeBy = vi.fn();
  const at = (volume: number) => rerender(<MiniPlayer media={{ ...SAMPLE.media, volume }} actions={{ volumeBy }} />);
  at(0.6);
  fireEvent.click(screen.getByRole("button", { name: "Volume up" }));
  fireEvent.click(screen.getByRole("button", { name: "Volume down" }));
  expect(volumeBy.mock.calls).toEqual([[0.05], [-0.05]]);
  expect(screen.getByRole("status").textContent).toBe("60%");
  at(1);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Volume up" }).disabled).toBe(true);
  at(Number.NaN);
  expect(screen.getByRole("status").textContent).toBe("–");
  // Nobody knows where it stands, so it may go either way.
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Volume down" }).disabled).toBe(false);
});

it("the stage carries what every component styles from", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const settings = { ...DEFAULTS, look: "vinyl", mode: "light", effects: "lite", screen: "stats" } as const;
  const { container, rerender } = render(<Stage settings={settings} frozen>x</Stage>);
  const stage = container.querySelector<HTMLElement>("[data-stage]")!;
  expect(stage.dataset).toMatchObject({ look: "vinyl", mode: "light", fx: "lite", screen: "stats", frozen: "true" });
  rerender(<Stage settings={settings}>x</Stage>);
  expect(stage.hasAttribute("data-frozen")).toBe(false);
  vi.unstubAllGlobals();
});

it("the key readout lists the last five events, and is not there unless asked for", () => {
  const { container, unmount } = render(<KeyProbe />);
  expect(container.firstChild).toBeNull();
  unmount();
  history.replaceState(null, "", "?keys=1");
  render(<KeyProbe />);
  const lines = () => [...document.querySelectorAll("[data-key-probe] > div")].map((line) => line.textContent);
  fireEvent.keyDown(window, { key: "Enter", code: "Enter" });
  fireEvent.keyDown(window, { key: "Enter", code: "Enter", repeat: true });
  fireEvent.keyUp(window, { key: "Enter", code: "Enter" });
  expect(lines()).toHaveLength(2);
  expect(lines()[0]).toMatch(/^up key "Enter" code Enter .* held \d+ ms$/);
  for (let i = 0; i < 6; i++) fireEvent.wheel(window, { deltaX: -100, deltaY: i });
  expect(lines()).toHaveLength(5);
  expect(lines()[0]).toBe("wheel deltaX -100 deltaY 5 mode 0");
  history.replaceState(null, "", "/");
});
