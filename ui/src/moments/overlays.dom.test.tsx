// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE } from "../data/sample";
import type { Pomodoro } from "../data/types";
import { HOLD_CARD, holdCardPlace, overlaps } from "./aboveOverlay";
import { BlockDoneOverlay } from "./BlockDoneOverlay";
import { Empty } from "./Empty";
import { Glance } from "./Glance";
import { HoldOverlay } from "./HoldOverlay";
import { PcOff } from "./PcOff";
import { TimerFrame } from "./TimerFrame";
import { VolumeOverlay } from "./VolumeOverlay";

afterEach(cleanup);

/** Work 50, break 10, work 50, with the first block part way through. */
const timer: Pomodoro = {
  blocks: [
    { kind: "work", minutes: 50 },
    { kind: "break", minutes: 10 },
    { kind: "work", minutes: 50 },
  ],
  current: 0,
  leftSec: 1200,
  running: true,
  endsAt: "3:10 PM",
};
const words = (container: HTMLElement) => container.textContent ?? "";

describe("BlockDoneOverlay", () => {
  it.each([
    ["work ended mid-session", { finished: 0, current: 1 }, "Break time", "Start break", "Stop"],
    ["a break ended", { finished: 1, current: 2 }, "Back to work", "Start work", "Stop"],
    ["the last block ended", { finished: 2, current: 0 }, "Session done", "Start again", "Close"],
  ])("when %s, the first button goes on and the second stops", (_case, state, headline, start, dismiss) => {
    const actions = { togglePomodoro: vi.fn(), stopTimer: vi.fn() };
    render(<BlockDoneOverlay pomodoro={{ ...timer, running: false, ...state }} actions={actions} />);
    screen.getByText(headline);
    const [first, second, ...rest] = screen.getAllByRole("button");
    expect([first?.textContent, second?.textContent, rest.length]).toEqual([start, dismiss, 0]);
    fireEvent.click(first!);
    expect([actions.togglePomodoro.mock.calls.length, actions.stopTimer.mock.calls.length]).toEqual([1, 0]);
    fireEvent.click(second!);
    expect([actions.togglePomodoro.mock.calls.length, actions.stopTimer.mock.calls.length]).toEqual([1, 1]);
  });

  it("the buddy's line needs the buddy, and nothing is drawn while no block has ended", () => {
    const actions = { togglePomodoro() {}, stopTimer() {} };
    const ended = { ...timer, running: false, finished: 0, current: 1 };
    const { container, rerender } = render(<BlockDoneOverlay pomodoro={ended} actions={actions} art={<i />} says="Nice work!" />);
    screen.getByText("Nice work!");
    rerender(<BlockDoneOverlay pomodoro={ended} actions={actions} says="Nice work!" />);
    expect(screen.queryByText("Nice work!")).toBeNull();
    rerender(<BlockDoneOverlay pomodoro={timer} actions={actions} art={<i />} says="Nice work!" />);
    expect(container.innerHTML).toBe("");
  });
});

describe("Glance", () => {
  const media = { ...SAMPLE.media, title: "Night Drive", artist: "Lumen Fields" };

  it("joins the title and the artist, and leaves no separator without an artist", () => {
    const { rerender } = render(<Glance media={media} pomodoro={timer} clock="2:32 PM" />);
    screen.getByText("Night Drive · Lumen Fields");
    rerender(<Glance media={{ ...media, artist: "" }} pomodoro={timer} clock="2:32 PM" />);
    screen.getByText("Night Drive");
  });

  it("takes the dark colours of the look it is in, also in light mode", () => {
    render(
      <div data-look="bento" data-mode="light">
        <Glance media={media} pomodoro={timer} clock="2:32 PM" />
      </div>,
    );
    const { look, mode } = screen.getByRole("status").dataset;
    expect({ look, mode }).toEqual({ look: "bento", mode: "dark" });
  });
});

describe("PcOff", () => {
  const at = new Date(2026, 0, 5, 14, 32);

  it.each([
    ["running", {}, "Work · 1 of 3", "Press the dial to pause the timer"],
    ["paused", { running: false }, "Work · 1 of 3, paused", "Press the dial to resume the timer"],
    ["ready", { running: false, leftSec: 3000 }, "Work · 1 of 3, ready", "Press the dial to start the timer"],
  ])("says what a %s timer does", (_case, state, caption, hint) => {
    const { container } = render(<PcOff pc="Desktop" pomodoro={{ ...timer, ...state }} at={at} />);
    screen.getByText(caption);
    screen.getByText(hint);
    screen.getByText("Desktop is asleep or off");
    expect(words(container)).toContain("Monday, January 5");
  });

  it("does not speak of the dial when there is no timer", () => {
    const { container } = render(<PcOff pc="Desktop" pomodoro={{ ...timer, blocks: [], running: false }} at={at} />);
    expect(words(container)).not.toContain("dial");
  });
});

describe("the hold card", () => {
  const buddyAt = (x: number, y: number) => ({ x, y, width: 76, height: 76 });

  it("is in the middle, and moves only for a buddy it would cut", () => {
    const middle = { x: 210, y: 104 };
    expect(holdCardPlace(null)).toEqual(middle);
    expect(holdCardPlace(buddyAt(696, 295))).toEqual(middle);
    expect(holdCardPlace(buddyAt(305, 88))).toEqual({ x: 210, y: 172 });
    expect(holdCardPlace(buddyAt(315, 189))).toEqual({ x: 404, y: 104 });
    expect(holdCardPlace(buddyAt(420, 230))).toEqual({ x: 16, y: 104 });
  });

  it("never leaves the screen, and is clear of the buddy unless the buddy is dead centre", () => {
    for (let x = 0; x <= 724; x += 4) {
      for (let y = 0; y <= 404; y += 4) {
        const place = holdCardPlace(buddyAt(x, y));
        const card = { ...place, ...HOLD_CARD };
        expect(card.x >= 16 && card.y >= 0 && card.x + card.width <= 784 && card.y + card.height <= 464).toBe(true);
        if (overlaps(card, buddyAt(x, y))) expect(x > 320 && x < 404 && y > 100).toBe(true);
      }
    }
  });

  it("says which PC, and how far the hold has got", () => {
    render(<HoldOverlay label="Sleep" icon="moon" progress={0.5} pc="Desktop" />);
    expect(screen.getByRole("status").getAttribute("aria-label")).toBe("Sleep. Keep holding · Desktop, 50 percent");
    screen.getByText("Let go to cancel");
  });
});

it("the volume stays within 0 to 100, and an unknown one is 0", () => {
  const { rerender } = render(<VolumeOverlay media={{ ...SAMPLE.media, volume: 1.4 }} />);
  screen.getByText("100");
  rerender(<VolumeOverlay media={{ ...SAMPLE.media, volume: Number.NaN }} />);
  screen.getByText("0");
});

it("the timer frame draws the share gone, and only its track before that", () => {
  const { container, rerender } = render(<TimerFrame pomodoro={{ ...timer, leftSec: 1500 }} />);
  expect(container.querySelector("[stroke-dasharray]")?.getAttribute("stroke-dasharray")).toBe("0.5 1");
  rerender(<TimerFrame pomodoro={{ ...timer, leftSec: 3000 }} />);
  expect(container.querySelectorAll("rect")).toHaveLength(1);
});

it("an empty screen says what is missing and what to do", () => {
  render(<Empty title="No tiles yet" line="Tiles you set up on the PC show up here." />);
  expect(words(screen.getByRole("status"))).toBe("No tiles yetTiles you set up on the PC show up here.");
});
