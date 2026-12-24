// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DeckTile as Tile } from "../data/types";
import { SAMPLE } from "../data/sample";
import { DeckTile } from "./DeckTile";
import { MiniPlayer } from "./MiniPlayer";
import { ProgressBar } from "./ProgressBar";
import { ScrubZone } from "./ScrubZone";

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
  rerender(<MiniPlayer media={SAMPLE.media} pcOn={false} pc="Desktop" onOpen={() => {}} />);
  expect(screen.getByRole("group").textContent).toBe("Desktop is asleep or off");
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

it("a bar holds an odd value to its ends", () => {
  const { rerender } = render(<ProgressBar label="x" value={Number.NaN} />);
  const now = () => screen.getByRole("progressbar").getAttribute("aria-valuenow");
  expect(now()).toBe("0");
  rerender(<ProgressBar label="x" value={-1} />);
  expect(now()).toBe("0");
  rerender(<ProgressBar label="x" value={7} />);
  expect(now()).toBe("100");
});
