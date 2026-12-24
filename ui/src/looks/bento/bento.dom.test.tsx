// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE } from "../../data/sample";
import type { Gpu } from "../../data/types";
import { NO_ACTIONS } from "../../state/actions";
import { Deck } from "./Deck";
import { GpuCard, MusicCard, TimerCard } from "./MiniCard";
import { Tabs } from "./Tabs";

afterEach(cleanup);

const [first, second] = SAMPLE.stats.gpus as [Gpu, Gpu];
const cool = { load: 5, tempC: 40 };
const hot = { load: 99, tempC: 88 };

describe("the small GPU card", () => {
  const shown = (one: Partial<Gpu>, two: Partial<Gpu>) => {
    render(<GpuCard stats={{ ...SAMPLE.stats, gpus: [{ ...first, ...one }, { ...second, ...two }] }} />);
    return screen.getByRole("progressbar").getAttribute("aria-label");
  };
  it("stays on the first GPU while a cool second one is busier", () => expect(shown(cool, { load: 60, tempC: 50 })).toBe("GPU 0 load"));
  it("stays on the first GPU when both are hot", () => expect(shown({ load: 90 }, hot)).toBe("GPU 0 load"));
  it("shows another GPU, by its name, when only that one is hot", () => {
    expect(shown(cool, hot)).toBe("GPU 1 load");
    expect(screen.getByText("GPU 1")).toBeTruthy();
  });
});

describe("the small cards as buttons", () => {
  it("go to their screens, and the music card's round button still plays and pauses", () => {
    const open = vi.fn();
    const togglePlay = vi.fn();
    render(
      <>
        <TimerCard pomodoro={SAMPLE.pomodoro} open={open} />
        <GpuCard stats={SAMPLE.stats} open={open} />
        <MusicCard media={SAMPLE.media} actions={{ togglePlay }} open={open} />
      </>,
    );
    for (const name of [/Open Pomodoro/, /Open Stats/, /Open Now playing/]) fireEvent.click(screen.getByRole("button", { name }));
    expect(open.mock.calls).toEqual([["pomodoro"], ["stats"], ["now"]]);
    expect(togglePlay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Pause Night Drive" }));
    expect(togglePlay).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(3);
  });
});

describe("the Deck's pages", () => {
  const { media, pomodoro, stats } = SAMPLE;
  const marks = (count: number, page: number) => {
    const showDeckPage = vi.fn();
    const pages = Array.from({ length: count }, (_, i) => ({ name: `Set ${i + 1}`, tiles: SAMPLE.deck.tiles }));
    render(<Deck {...{ media, pomodoro, stats }} deck={{ ...SAMPLE.deck, pages, page }} actions={{ ...NO_ACTIONS, showDeckPage }} />);
    return { showDeckPage, names: screen.queryAllByRole("button", { name: /^Set / }).map((mark) => mark.getAttribute("aria-label")) };
  };
  it("have no control when there is only one", () => expect(marks(1, 0).names).toEqual([]));
  it("open by their place", () => {
    const { showDeckPage } = marks(3, 0);
    fireEvent.click(screen.getByRole("button", { name: "Set 3" }));
    expect(showDeckPage).toHaveBeenCalledWith(2);
  });
  it.each([
    [0, ["Set 1", "Set 2", "Set 3", "Set 4"]],
    [3, ["Set 3", "Set 4", "Set 5", "Set 6"]],
    [6, ["Set 4", "Set 5", "Set 6", "Set 7"]],
  ])("show the marks around page %i when there are many", (page, names) => expect(marks(7, page).names).toEqual(names));
});

describe("the tabs", () => {
  it("have a gear only when Settings can be opened", () => {
    const onSettings = vi.fn();
    const { rerender } = render(<Tabs current="now" onPick={() => {}} />);
    expect(screen.queryByRole("button", { name: "Settings" })).toBeNull();
    rerender(<Tabs current="now" onPick={() => {}} onSettings={onSettings} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(onSettings).toHaveBeenCalledTimes(1);
  });
});
