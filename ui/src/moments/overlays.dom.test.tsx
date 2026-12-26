// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE } from "../data/sample";
import type { PomodoroTimer } from "../data/types";
import { phaseOver, setupTimer, stopTimer } from "../state/timer";
import { HOLD_CARD, holdCardPlace, overlaps } from "./aboveOverlay";
import { Empty } from "./Empty";
import { Fade, LEAVE_MS } from "./Fade";
import { Glance } from "./Glance";
import { HoldOverlay } from "./HoldOverlay";
import { PcOff } from "./PcOff";
import { Peek } from "./Peek";
import { StopQuestion } from "./StopQuestion";
import { SummaryNotice } from "./SummaryNotice";
import { TimerFrame } from "./TimerFrame";
import { TurnNotice } from "./TurnNotice";
import { VolumeOverlay } from "./VolumeOverlay";

afterEach(cleanup);

/** Work of 50 minutes with 20 left, and breaks of 10. */
const timer: PomodoroTimer = { workMin: 50, breakMin: 10, state: "running", phase: "work", round: 3, leftSec: 1200, roundsDone: 2, focusedSec: 7800, ranSec: 9000, endsAt: "3:10 PM" };
const with_ = (over: Partial<PomodoroTimer>): PomodoroTimer => ({ ...timer, ...over });
const words = (container: HTMLElement) => container.textContent ?? "";

describe("TurnNotice", () => {
  const rest = phaseOver(timer);
  it.each([
    ["the break begins", rest, "Round 3 done", "Break time", "10 min · 10:00 left", "Round 3 done. Break time · 10 min"],
    ["work begins", phaseOver(rest), "Round 4", "Back to work", "50 min · 50:00 left", "Round 4. Back to work · 50 min"],
  ])("when %s, says so with the round, and that the time runs", (_case, pomodoro, caption, headline, time, all) => {
    render(<TurnNotice pomodoro={pomodoro} onDismiss={() => {}} />);
    for (const line of [caption, headline, time]) screen.getByText(line);
    // Read out once and whole, and not again with every second.
    expect(screen.getByRole("status").textContent).toBe(all);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("goes away on a tap anywhere, and is not there without a changeover", () => {
    const onDismiss = vi.fn();
    const { container, rerender } = render(<TurnNotice pomodoro={rest} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByText("Break time"));
    fireEvent.click(container.firstElementChild!);
    expect(onDismiss).toHaveBeenCalledTimes(2);
    rerender(<TurnNotice pomodoro={timer} onDismiss={onDismiss} />);
    expect(container.innerHTML).toBe("");
  });

  it("has the buddy's line only with the buddy", () => {
    const { rerender } = render(<TurnNotice pomodoro={rest} onDismiss={() => {}} art={<i />} says="Nice work!" />);
    screen.getByText("Nice work!");
    rerender(<TurnNotice pomodoro={rest} onDismiss={() => {}} says="Nice work!" />);
    expect(screen.queryByText("Nice work!")).toBeNull();
  });
});

it("the summary says what the session came to, and closes on a tap", () => {
  const onDismiss = vi.fn();
  render(<SummaryNotice pomodoro={stopTimer(timer)} onDismiss={onDismiss} />);
  screen.getByText("3 rounds · 2 h 10 min focused");
  expect(screen.getByRole("status").textContent).toBe("Session done. 3 rounds · 2 h 10 min focused");
  fireEvent.click(screen.getByText("Session done"));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

describe("StopQuestion", () => {
  it("has two answers, marks the one the dial is on, and a tap beside the card keeps going", () => {
    const actions = { confirmStop: vi.fn(), cancelStop: vi.fn() };
    const { container, rerender } = render(<StopQuestion pomodoro={with_({ confirmStop: true })} answer="stop" actions={actions} />);
    expect(screen.getByRole("alertdialog").getAttribute("aria-label")).toBe("Stop the session? Round 3 · 2 h 10 min focused");
    const lit = () => screen.getAllByRole("button").filter((button) => "focus" in button.dataset).map((button) => button.textContent);
    expect(lit()).toEqual(["Stop"]);
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    fireEvent.click(screen.getByText("Stop the session?"));
    expect([actions.confirmStop.mock.calls.length, actions.cancelStop.mock.calls.length]).toEqual([1, 0]);
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));
    fireEvent.click(container.firstElementChild!);
    expect([actions.confirmStop.mock.calls.length, actions.cancelStop.mock.calls.length]).toEqual([1, 2]);
    rerender(<StopQuestion pomodoro={with_({ confirmStop: true })} answer="keep" actions={actions} />);
    expect(lit()).toEqual(["Keep going"]);
  });
});

/** 2:32 PM on Monday, January 5. */
const NOW = { year: 2026, month: 0, day: 5, weekday: 1, hours: 14, minutes: 32 };

describe("Glance", () => {
  const media = { ...SAMPLE.media, title: "Night Drive", artist: "Lumen Fields" };

  it("joins the title and the artist, and leaves no separator without an artist", () => {
    const { rerender } = render(<Glance media={media} pomodoro={timer} now={NOW} />);
    screen.getByText("Night Drive · Lumen Fields");
    rerender(<Glance media={{ ...media, artist: "" }} pomodoro={timer} now={NOW} />);
    screen.getByText("Night Drive");
  });

  it("says which phase runs, and makes a changeover stand out", () => {
    const { container, rerender } = render(<Glance media={media} pomodoro={timer} now={NOW} />);
    screen.getByText("Work · Round 3");
    expect(container.querySelector("[data-turned]")).toBeNull();
    rerender(<Glance media={media} pomodoro={phaseOver(timer)} now={NOW} />);
    screen.getByText("Break time · 10 min");
    expect(container.querySelector("[data-turned]")).not.toBeNull();
    rerender(<Glance media={media} pomodoro={with_({ phase: "break", leftSec: 500 })} now={NOW} />);
    screen.getByText("Break · Round 3");
    // With nothing counting, the clock is the big figure.
    rerender(<Glance media={media} pomodoro={setupTimer(timer)} now={NOW} />);
    expect(words(container)).toContain("2:32 PM");
    expect(words(container)).not.toMatch(/Work|Break/);
  });

  it("says when the PC is away, and only then", () => {
    const { container, rerender } = render(<Glance media={media} pomodoro={timer} now={NOW} />);
    expect(words(container)).not.toContain("asleep");
    rerender(<Glance media={media} pomodoro={timer} now={NOW} away="Desktop is offline" />);
    screen.getByText("Desktop is offline");
    rerender(<Glance media={media} pomodoro={timer} now={NOW} away="" />);
    expect(screen.queryByText(/offline|asleep/)).toBeNull();
  });

  it("with the time not known draws no clock, and gives its place to the timer, the track or the PC's line", () => {
    const { container, rerender } = render(<Glance media={media} pomodoro={timer} />);
    const clock = () => container.querySelector("[data-clock]");
    expect(words(container)).toBe("Work · Round 320:00Night Drive · Lumen Fields");
    // A pause is the big figure too, and says that it is one. The bar is for a phase that runs.
    rerender(<Glance media={media} pomodoro={with_({ state: "paused" })} />);
    expect(words(container)).toBe("Work · Round 3, paused20:00Night Drive · Lumen Fields");
    expect(container.querySelector("[data-turned], .bg-acc\\/70")).toBeNull();
    rerender(<Glance media={media} pomodoro={setupTimer(timer)} />);
    expect(words(container)).toBe("Night DriveLumen Fields");
    rerender(<Glance media={{ ...media, title: "" }} pomodoro={setupTimer(timer)} away="Desktop is offline" />);
    expect(words(container)).toBe("Desktop is offline");
    rerender(<Glance media={{ ...media, title: "" }} pomodoro={setupTimer(timer)} />);
    expect(words(container)).toBe("");
    expect(clock()).toBeNull();
    // With a clock, a pause leaves the big figure to it, as it always did.
    rerender(<Glance media={media} pomodoro={with_({ state: "paused" })} now={NOW} />);
    // The date stands above the clock.
    expect(words(container)).toBe("Monday, January 52:32 PMNight Drive · Lumen Fields");
    expect(container.querySelector("[data-date]")?.textContent).toBe("Monday, January 5");
    expect(clock()?.textContent).toBe("2:32 PM");
  });

  it("takes the dark colours of the look it is in, also in light mode", () => {
    render(
      <div data-look="bento" data-mode="light">
        <Glance media={media} pomodoro={timer} now={NOW} />
      </div>,
    );
    const { look, mode } = screen.getByRole("status").dataset;
    expect({ look, mode }).toEqual({ look: "bento", mode: "dark" });
  });
});

describe("PcOff", () => {
  it.each([
    ["running", {}, "Work · Round 3", "Press the dial to pause the timer"],
    ["paused", { state: "paused" as const }, "Work · Round 3, paused", "Press the dial to resume the timer"],
    ["ready", { state: "setup" as const, leftSec: 3000 }, "50 min work · 10 min break", "Press the dial to start the timer"],
  ])("says what a %s timer does", (_case, state, caption, hint) => {
    const { container } = render(<PcOff pc="Desktop" pomodoro={with_(state)} now={NOW} />);
    screen.getByText(caption);
    screen.getByText(hint);
    screen.getByText("Desktop is asleep or off");
    expect(words(container)).toContain("Monday, January 5");
  });

  it("calls a PC with no name Your PC", () => {
    render(<PcOff pc="" pomodoro={timer} now={NOW} />);
    screen.getByText("Your PC is asleep or off");
  });

  it("says that the PC is off only when it is, and otherwise how the link stands and what to do", () => {
    const shown = (props: Partial<Parameters<typeof PcOff>[0]>) => {
      const { container, unmount } = render(<PcOff pc="Desktop" pomodoro={timer} now={NOW} {...props} />);
      const text = words(container);
      unmount();
      return text;
    };
    expect(shown({ link: "off" })).toContain("Desktop is asleep or offMusic, stats and the Deck return when it wakes");
    expect(shown({ link: "unreachable" })).toContain("Desktop is offlineMusic, stats and the Deck return when it is back");
    expect(shown({ link: "attention", linkReason: "not_paired" })).toContain("Not paired with this PCRun side-agent-setup pair on the PC");
    expect(shown({ link: "pairing" })).toContain("Pair with this PC?");
    for (const link of ["connecting", "pairing", "attention", "unreachable"] as const) expect(shown({ link })).not.toMatch(/asleep|wakes/);
  });

  it("with the time not known has no date and no clock: the timer stands in their place, once", () => {
    const { container, rerender } = render(<PcOff pc="Desktop" pomodoro={timer} staleSec={180} />);
    expect(words(container)).toBe("Work · Round 3Last seen 3 min ago20:00Desktop is asleep or offMusic, stats and the Deck return when it wakesPress the dial to pause the timer");
    expect(container.querySelector("[data-clock], [data-date]")).toBeNull();
    rerender(<PcOff pc="Desktop" pomodoro={with_({ state: "paused" })} />);
    expect(words(container)).toContain("Work · Round 3, paused20:00Desktop");
    rerender(<PcOff pc="Desktop" pomodoro={timer} now={NOW} />);
    expect(words(container)).toBe("Monday, January 52:32PM20:00Work · Round 3Desktop is asleep or offMusic, stats and the Deck return when it wakesPress the dial to pause the timer");
  });

  it("says when the PC was last heard, once that is a while ago", () => {
    const { container, rerender } = render(<PcOff pc="Desktop" pomodoro={timer} now={NOW} />);
    expect(words(container)).not.toContain("Last seen");
    rerender(<PcOff pc="Desktop" pomodoro={timer} now={NOW} staleSec={180} />);
    screen.getByText("Last seen 3 min ago");
  });

});

describe("the hold card", () => {
  const buddyAt = (x: number, y: number) => ({ x, y, width: 76, height: 76 });

  it("is in the middle, and moves only for a buddy it would cut", () => {
    const middle = { x: 230, y: 164 };
    expect(holdCardPlace(null)).toEqual(middle);
    expect(holdCardPlace(buddyAt(696, 295))).toEqual(middle);
    expect(holdCardPlace(buddyAt(305, 100))).toEqual({ x: 230, y: 188 });
    expect(holdCardPlace(buddyAt(305, 290))).toEqual({ x: 230, y: 126 });
  });

  it("never leaves the screen, and is always clear of the buddy when there is no tile", () => {
    for (let x = 0; x <= 724; x += 4) {
      for (let y = 0; y <= 404; y += 4) {
        const place = holdCardPlace(buddyAt(x, y));
        const card = { ...place, ...HOLD_CARD };
        expect(card.x >= 16 && card.y >= 0 && card.x + card.width <= 784 && card.y + card.height <= 464).toBe(true);
        expect(overlaps(card, buddyAt(x, y))).toBe(false);
      }
    }
  });

  it("goes above the held tile, and is clear of it wherever a look draws it", () => {
    expect(holdCardPlace(null, { x: 406, y: 252, width: 176, height: 180 })).toEqual({ x: 324, y: 88 });
    // Eight tiles in two rows, small ones and ones that fill the screen, with a buddy anywhere.
    for (const { top, width, height } of [{ top: 126, width: 180, height: 72 }, { top: 62, width: 188, height: 180 }]) {
      for (let place = 0; place < 8; place++) {
        const tile = { x: 14 + (place % 4) * (width + 8), y: top + (place >> 2) * (height + 8), width, height };
        for (const buddy of [null, buddyAt(20, 60), buddyAt(300, 200), buddyAt(500, 100), buddyAt(700, 380)]) {
          expect(overlaps({ ...holdCardPlace(buddy, tile), ...HOLD_CARD }, tile)).toBe(false);
        }
      }
    }
  });

  it("says which PC, and how far the hold has got", () => {
    render(<HoldOverlay label="Sleep" icon="moon" progress={0.5} pc="Desktop" />);
    expect(screen.getByRole("status").getAttribute("aria-label")).toBe("Sleep. Keep holding · Desktop, 50 percent");
    screen.getByText("Let go to cancel");
  });
});

it("the volume stays within 0 to 100, both ends look like ends, and an unknown one is no 0", () => {
  const { container, rerender } = render(<VolumeOverlay media={{ ...SAMPLE.media, volume: 0.5 }} />);
  const silent = () => container.querySelector("[data-silent]") !== null;
  expect([silent(), screen.queryByText("Max")]).toEqual([false, null]);
  rerender(<VolumeOverlay media={{ ...SAMPLE.media, volume: 1.4 }} />);
  screen.getByText("100");
  screen.getByText("Max");
  rerender(<VolumeOverlay media={{ ...SAMPLE.media, volume: Number.NaN }} />);
  screen.getByText("–");
  expect([silent(), container.querySelectorAll('path[class*="stroke-"]').length]).toEqual([false, 0]);
  rerender(<VolumeOverlay media={{ ...SAMPLE.media, volume: 0 }} />);
  screen.getByLabelText("Volume 0%");
  expect(silent()).toBe(true);
});

it("a long time left is written in hours in every moment, as on the looks", () => {
  const long = with_({ workMin: 180, leftSec: 180 * 60 });
  for (const moment of [
    <Glance media={SAMPLE.media} pomodoro={long} />,
    <PcOff pc="Desktop" pomodoro={long} />,
    <Peek screen="pomodoro" button={1} data={{ ...SAMPLE, pomodoro: long }} />,
  ]) {
    const { container, unmount } = render(moment);
    expect(words(container)).toContain("3:00h");
    expect(words(container)).not.toContain("180:00");
    unmount();
  }
});

it("the peek at Stats has the memory, and a busy bar but no other in the warning colour", () => {
  const stats = { ...SAMPLE.stats, cpuLoad: 90, gpus: [{ ...SAMPLE.stats.gpus[0]!, load: 10, tempC: 84 }] };
  const { container } = render(<Peek screen="stats" button={2} data={{ ...SAMPLE, stats }} />);
  screen.getByText("RAM");
  expect(container.querySelectorAll(".bg-warn")).toHaveLength(1);
});

it("a moment that leaves stays while it fades, out of reach, and is then gone", () => {
  vi.useFakeTimers();
  const { container, rerender } = render(<Fade show><b>60</b></Fade>);
  expect(container.querySelector("[data-leaving]")).toBeNull();
  rerender(<Fade show={false}>{null}</Fade>);
  expect(container.querySelector("[data-leaving][aria-hidden]")?.textContent).toBe("60");
  act(() => vi.advanceTimersByTime(LEAVE_MS));
  expect(container.innerHTML).toBe("");
  rerender(<Fade show><b>65</b></Fade>);
  expect(words(container)).toBe("65");
  vi.useRealTimers();
});

describe("TimerFrame", () => {
  /** What of the line has filled: each edge with how far its bar still has to slide, and each corner with its share. */
  const filled = (leftSec: number) => {
    const { container, unmount } = render(<TimerFrame pomodoro={with_({ leftSec })} />);
    const edges = [...container.querySelectorAll<HTMLElement>("[data-edge]")].map((bar) => `${bar.dataset.edge} ${bar.style.transform}`);
    const corners = [...container.querySelectorAll<SVGElement>("[data-corner]")].map((bend) => `${bend.dataset.corner} ${bend.getAttribute("stroke-dasharray")}`);
    expect(container.querySelectorAll("rect")).toHaveLength(2);
    unmount();
    return { edges, corners };
  };
  // A full edge's bar reaches 2 px past it at each end.
  const full = ["top translateX(-2px)", "right translateY(-2px)", "bottom translateX(2px)", "left translateY(2px)"];

  it("before any of the block has gone, draws only the track and what lies under it", () => {
    expect(filled(3000)).toEqual({ edges: [], corners: [] });
  });
  it("fills clockwise from the top-left, one edge after another", () => {
    // Halfway round is the bottom-right corner, with that corner filled.
    expect(filled(1500)).toEqual({ edges: full.slice(0, 2), corners: ["top 23 23", "right 23 23"] });
    // An eighth is part of the top edge, whose bar comes in from the left.
    expect(filled(2625)).toEqual({ edges: ["top translateX(-454px)"], corners: [] });
    // Three quarters: the bottom one comes in from the right.
    expect(filled(750)).toEqual({ edges: [...full.slice(0, 2), "bottom translateX(141px)"], corners: ["top 23 23", "right 23 23"] });
  });
  it("is dashed in a break", () => {
    const dashes = (phase: "work" | "break") => {
      const { container, unmount } = render(<TimerFrame pomodoro={with_({ phase, leftSec: 60 })} />);
      const count = container.querySelectorAll('[class*="break-dashes"]').length;
      unmount();
      return count;
    };
    expect([dashes("work"), dashes("break")]).toEqual([0, 4]);
  });
  it("is whole when the phase is over", () => {
    expect(filled(0)).toEqual({ edges: full, corners: ["top 23 23", "right 23 23", "bottom 23 23", "left 23 23"] });
  });
  it("moves one bar a tick and leaves the rest of the page alone", async () => {
    const { container, rerender } = render(<TimerFrame pomodoro={with_({ leftSec: 1200 })} />);
    const watch = new MutationObserver(() => {});
    watch.observe(container, { subtree: true, childList: true, attributes: true, characterData: true });
    rerender(<TimerFrame pomodoro={with_({ leftSec: 1190 })} />);
    expect(watch.takeRecords().map(({ target }) => (target as HTMLElement).dataset.edge)).toEqual(["bottom"]);
    watch.disconnect();
  });
});

it("an empty screen says what is missing and what to do", () => {
  render(<Empty title="No tiles yet" line="Tiles you set up on the PC show up here." />);
  expect(words(screen.getByRole("status"))).toBe("No tiles yetTiles you set up on the PC show up here.");
});

describe("the notice that a countdown is up", () => {
  const up = { ...setupTimer({ workMin: 25, breakMin: 5, kind: "countdown" as const }), state: "summary" as const, summary: { rounds: 0, focusedSec: 0, shownSec: 0, ended: { what: "timeUp" as const, sec: 1500 } } };

  it("flashes and sends rings out from the dial's place, and a session that was stopped does neither", () => {
    const { container, unmount } = render(<SummaryNotice pomodoro={up} onDismiss={() => {}} />);
    expect(container.textContent).toContain("Time's up");
    expect(container.querySelectorAll("[data-alarm-flash]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-alarm-glow]")).toHaveLength(3);
    expect(container.querySelectorAll("[data-ring-out]")).toHaveLength(3);
    // Only the rings that move: the three still ones are left out.
    expect(container.querySelectorAll("[data-ripple]")).toHaveLength(0);
    expect(container.querySelector("[data-tally]")).toBeNull();
    unmount();
    const stopped = stopTimer({ ...setupTimer({ workMin: 25, breakMin: 5 }), state: "running", focusedSec: 600, ranSec: 600, leftSec: 900 });
    const plain = render(<SummaryNotice pomodoro={stopped} onDismiss={() => {}} />);
    expect(plain.container.textContent).toContain("Session done");
    expect(plain.container.querySelector("[data-alarm-flash], [data-alarm-glow], [data-ring-out]")).toBeNull();
  });
});
