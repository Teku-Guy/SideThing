// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_BLOCK_MIN, MIN_BLOCK_MIN } from "../data/pomodoro";
import { SAMPLE } from "../data/sample";
import type { DeckTile, Gpu, Media, Pomodoro } from "../data/types";
import { SCREEN_NAMES, SCREENS } from "../settings";
import { NO_ACTIONS, type Actions } from "../state/actions";
import { LOOKS, type LookId } from "./ids";
import { LOOK_PARTS, type LookParts, type ScreenProps } from "./registry";

/** Every look draws its own controls, so each one's wiring is checked: the right action, once, and no other. */

/** What a look calls its controls, and which of the optional ones it draws. */
interface Controls {
  /** The main button's whole name, from its word. */
  primary: (word: string) => string;
  skip: string;
  reset: string;
  /** What becomes of Reset before a block has begun: it dims, or it is not there to press. */
  resetWhenReady: "disabled" | "gone";
  /** Whether the Deck has a control for each page. */
  pages: boolean;
  /** Small play/pause controls on the other screens, by the name they have while music plays. */
  music?: { name: string; on: ("Pomodoro" | "Stats" | "Deck")[] };
}
const theBlock = (word: string) => `${word} the block`;
const justTheWord = (word: string) => word;
const SKIP = "Skip to the next block";
const EVERYWHERE: ("Pomodoro" | "Stats" | "Deck")[] = ["Pomodoro", "Stats", "Deck"];

const CONTROLS: Record<LookId, Controls> = {
  "green-room": {
    primary: theBlock, skip: SKIP, reset: "Restart the block", resetWhenReady: "disabled", pages: true,
    music: { name: "Pause", on: EVERYWHERE },
  },
  mono: { primary: justTheWord, skip: "Skip", reset: "Reset", resetWhenReady: "disabled", pages: true },
  vinyl: { primary: theBlock, skip: SKIP, reset: "Restart the block", resetWhenReady: "disabled", pages: true },
  bento: {
    primary: theBlock, skip: SKIP, reset: "Reset the block", resetWhenReady: "disabled", pages: true,
    music: { name: "Pause Night Drive", on: EVERYWHERE },
  },
  canvas: { primary: justTheWord, skip: SKIP, reset: "Reset the block", resetWhenReady: "disabled", pages: true },
  aurora: { primary: theBlock, skip: SKIP, reset: "Reset the block", resetWhenReady: "disabled", pages: true },
  "car-mode": { primary: justTheWord, skip: "Skip", reset: "Reset", resetWhenReady: "disabled", pages: true },
  liquid: { primary: theBlock, skip: SKIP, reset: "Reset the block", resetWhenReady: "disabled", pages: true },
};

/** Every action called since the last look at it, in order, each with what it was given. */
let calls: unknown[][] = [];
const spies = () =>
  Object.fromEntries(
    Object.keys(NO_ACTIONS).map((name) => [name, vi.fn((...args: unknown[]) => void calls.push([name, ...args]))]),
  ) as unknown as Actions;

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const noButton = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();
/** Presses a control and gives every action that called. */
const press = (name: string | RegExp) => {
  calls = [];
  fireEvent.click(button(name));
  return calls;
};

/** A block of this length that has not begun. */
const ready = (minutes: number): Pomodoro => ({
  ...SAMPLE.pomodoro,
  blocks: [{ kind: "work", minutes }, { kind: "break", minutes: 10 }],
  leftSec: minutes * 60,
  running: false,
  endsAt: "",
});
const LESS = "5 minutes less";
const MORE = "5 minutes more";
const HINT = /Turn to set · press to start/;

let hiding: HTMLStyleElement;
beforeEach(() => {
  calls = [];
  // Tailwind is not loaded here. Some looks keep a control's place with this class, so without
  // the rule the tests would find a control that nobody can see or press.
  hiding = document.head.appendChild(document.createElement("style"));
  hiding.textContent = ".invisible { visibility: hidden }";
});
afterEach(() => {
  cleanup();
  hiding.remove();
});

describe.each(LOOKS.map(({ id }) => id))("%s", (look) => {
  const parts = LOOK_PARTS[look];
  const its = CONTROLS[look];
  const show = (part: Exclude<keyof LookParts, "Tabs" | "Backdrop">, props: Partial<ScreenProps> = {}) => {
    const Screen = parts[part];
    const { media, pomodoro, stats, deck } = SAMPLE;
    return render(<Screen {...{ media, pomodoro, stats, deck }} actions={spies()} {...props} />);
  };

  describe("Pomodoro", () => {
    it("ready: starts, skips, and makes the block shorter or longer", () => {
      show("Pomodoro", { pomodoro: ready(50) });
      expect(press(its.primary("Start"))).toEqual([["togglePomodoro"]]);
      expect(press(its.skip)).toEqual([["skipBlock"]]);
      expect(press(LESS)).toEqual([["adjustBlockMinutes", -5]]);
      expect(press(MORE)).toEqual([["adjustBlockMinutes", 5]]);
    });

    it("ready: has nothing to reset", () => {
      show("Pomodoro", { pomodoro: ready(50) });
      if (its.resetWhenReady === "gone") noButton(its.reset);
      else expect(button(its.reset).disabled).toBe(true);
    });

    it.each([
      [MIN_BLOCK_MIN, true, false],
      [50, false, false],
      [MAX_BLOCK_MIN, false, true],
    ])("ready at %i minutes: minus disabled is %s, plus disabled is %s", (minutes, less, more) => {
      show("Pomodoro", { pomodoro: ready(minutes) });
      expect([button(LESS).disabled, button(MORE).disabled]).toEqual([less, more]);
    });

    it("says how to set the length only while the dial sets it", () => {
      const { unmount } = show("Pomodoro", { pomodoro: ready(50), focus: { index: null, scrubbing: false, setting: true } });
      expect(screen.getByText(HINT)).toBeTruthy();
      unmount();
      show("Pomodoro", { pomodoro: ready(50), focus: { index: null, scrubbing: false, setting: false } });
      expect(screen.queryByText(HINT)).toBeNull();
    });

    it("says that Back undoes a skip or a reset, in place of how to set the length", () => {
      for (const pomodoro of [ready(50), SAMPLE.pomodoro]) {
        const { unmount } = show("Pomodoro", { pomodoro, focus: { index: null, scrubbing: false, setting: !pomodoro.running, undo: "skip" } });
        expect(screen.getByText(/Back to undo/)).toBeTruthy();
        expect(screen.queryByText(HINT)).toBeNull();
        unmount();
      }
    });

    it("never writes a length that nobody knows as 0", () => {
      const blocks = SAMPLE.pomodoro.blocks.map((block) => ({ ...block, minutes: 0 }));
      const { container } = show("Pomodoro", { pomodoro: { ...SAMPLE.pomodoro, blocks } });
      expect(container.textContent).not.toMatch(/(Work|Break) ?0|\b0 min/);
      expect(container.textContent).toMatch(/–/);
    });

    it("never says that the PC is off when that is not known", () => {
      const { container, unmount } = show("Pomodoro", { pcOn: false, link: "unreachable" });
      expect(container.textContent).not.toContain("asleep");
      unmount();
      expect(show("Pomodoro", { pcOn: false, link: "connecting" }).container.textContent).not.toMatch(/asleep|offline/);
    });

    it("running: pauses, skips, resets, and says when the block ends", () => {
      show("Pomodoro");
      expect(press(its.primary("Pause"))).toEqual([["togglePomodoro"]]);
      expect(press(its.skip)).toEqual([["skipBlock"]]);
      expect(press(its.reset)).toEqual([["resetBlock"]]);
      expect(screen.getByText(/Ends 3:10 PM/)).toBeTruthy();
      noButton(LESS);
      noButton(MORE);
    });

    it("paused part way: resumes, skips and resets", () => {
      show("Pomodoro", { pomodoro: { ...SAMPLE.pomodoro, running: false, endsAt: "" } });
      expect(press(its.primary("Resume"))).toEqual([["togglePomodoro"]]);
      expect(press(its.skip)).toEqual([["skipBlock"]]);
      expect(press(its.reset)).toEqual([["resetBlock"]]);
      expect(screen.getByText(/Paused/)).toBeTruthy();
    });

    it("with no blocks: says so, and nothing that can be pressed does anything", () => {
      // No track either, so that a look's small music control has nothing to do here.
      show("Pomodoro", {
        pomodoro: { ...SAMPLE.pomodoro, blocks: [], leftSec: 0, running: false, endsAt: "" },
        media: { ...SAMPLE.media, title: "" },
      });
      expect(screen.getAllByText("No timer set").length).toBeGreaterThan(0);
      expect(button(its.primary("Start")).disabled).toBe(true);
      for (const control of screen.getAllByRole("button")) fireEvent.click(control);
      expect(calls).toEqual([]);
    });
  });

  describe("Now playing", () => {
    it("plays, pauses, and changes the track", () => {
      const { unmount } = show("NowPlaying");
      expect(press("Pause")).toEqual([["togglePlay"]]);
      expect(press("Previous")).toEqual([["previousTrack"]]);
      expect(press("Next")).toEqual([["nextTrack"]]);
      unmount();
      show("NowPlaying", { media: { ...SAMPLE.media, playing: false } });
      expect(press("Play")).toEqual([["togglePlay"]]);
    });

    it("jumps ten seconds back and forward", () => {
      show("NowPlaying");
      expect(press("Back 10 seconds")).toEqual([["seekBy", -10]]);
      expect(press("Forward 10 seconds")).toEqual([["seekBy", 10]]);
    });

    it("draws no bar and no 0 for a volume nobody reported", () => {
      const { container, unmount } = show("NowPlaying");
      const known = container.textContent;
      unmount();
      const unknown = show("NowPlaying", { media: { ...SAMPLE.media, volume: 0, volumeKnown: false } }).container.textContent;
      expect(screen.queryByRole("progressbar", { name: "Volume" })).toBeNull();
      expect(unknown).not.toMatch(/(^|\D)0%/);
      // Aurora writes no volume at all.
      if (look !== "aurora") {
        expect(unknown).not.toBe(known);
        expect(screen.getByRole("img", { name: "Volume not known" })).toBeTruthy();
      }
    });

    it("has nothing to seek with in a live stream, and still plays and pauses", () => {
      const live: Media = { ...SAMPLE.media, positionSec: 0, durationSec: 0 };
      show("NowPlaying", { media: live });
      noButton(/10 seconds/);
      noButton(/Scrub/);
      expect(press("Pause")).toEqual([["togglePlay"]]);
    });
  });

  describe("Deck", () => {
    // Without the recent runs, which some looks list as buttons with the same names as the tiles.
    const deck = { ...SAMPLE.deck, recent: [] };
    const tiles = deck.tiles.filter((tile) => !tile.hold);
    const holds = deck.tiles.filter((tile) => tile.hold);
    const named = (tile: DeckTile) => new RegExp(`^${tile.label}`);

    it("runs the tile that was tapped", () => {
      show("Deck", { deck });
      expect(tiles.map((tile) => press(named(tile)))).toEqual(tiles.map((tile) => [["runTile", tile.id]]));
    });

    it("never runs a hold tile on a click: a finger down on it starts a hold", () => {
      show("Deck", { deck });
      expect(holds.map((tile) => tile.id)).toEqual(["sleep", "shutdown"]);
      for (const tile of holds) {
        expect(press(named(tile))).toEqual([]);
        fireEvent.pointerDown(button(named(tile)));
        fireEvent.pointerUp(button(named(tile)));
        expect(calls).toEqual([["holdStart", tile.id], ["holdEnd"]]);
      }
    });

    it("makes Hold to run stand out on the tile that was only pressed", () => {
      const at = deck.tiles.findIndex((tile) => tile.hold);
      const line = (tooShort: boolean) => {
        const { unmount } = show("Deck", { deck, focus: { index: at, scrubbing: false, tooShort } });
        const [first, second] = screen.getAllByText("Hold to run").map((note) => note.outerHTML + note.parentElement!.className);
        unmount();
        return { first, second };
      };
      const [plain, bright] = [line(false), line(true)];
      expect(bright.first).not.toBe(plain.first);
      expect(bright.second).toBe(plain.second);
    });

    it("says that a tile failed, on that tile alone", () => {
      show("Deck", { deck: { ...deck, tiles: deck.tiles.map((tile) => (tile.id === "basalt" ? { ...tile, status: "failed" } : tile)) } });
      expect(within(button(/^Basalt/)).getByText("Didn't work")).toBeTruthy();
      expect(screen.getAllByText("Didn't work")).toHaveLength(1);
    });

    it(its.pages ? "opens the page that was tapped" : "draws no page controls", () => {
      show("Deck", { deck });
      deck.pages.forEach(({ name }, index) => {
        if (its.pages) expect(press(name)).toEqual([["showDeckPage", index]]);
        else noButton(name);
      });
    });
  });

  describe("Stats", () => {
    const [gpu] = SAMPLE.stats.gpus as [Gpu];
    it.each<[string, Gpu[]]>([
      ["no GPUs", []],
      ["four GPUs", [0, 1, 2, 3].map((n) => ({ ...gpu, name: `GPU ${n}` }))],
      ["a GPU of unknown temperature", [{ ...gpu, tempC: undefined }]],
    ])("draws %s", (_what, gpus) => {
      const { container } = show("Stats", { stats: { ...SAMPLE.stats, gpus } });
      expect(container.textContent).toContain("CPU");
      expect(container.textContent).not.toMatch(/NaN|undefined|null/);
    });
  });

  describe("Stats with no word from the PC", () => {
    const { pc, cpuThreads } = SAMPLE.stats;
    const nothing = { pc, cpuThreads, cpuLoad: undefined, cpuHistory: [], ramUsedGb: undefined, ramTotalGb: undefined, ramHistory: [], gpus: [], engines: [] };
    it("tells a PC without engines from one that has not been heard", () => {
      const { unmount } = show("Stats", { stats: nothing });
      expect(screen.getByText("Waiting for the PC")).toBeTruthy();
      unmount();
      show("Stats", { stats: { ...SAMPLE.stats, engines: [] } });
      expect(screen.getByText("No AI engine found")).toBeTruthy();
    });
    it("says how long ago it was last heard, and only then", () => {
      const { container, unmount } = show("Stats");
      expect(container.textContent).not.toContain("Last seen");
      unmount();
      show("Stats", { stats: nothing, staleSec: 180 });
      expect(screen.getByText("Last seen 3 min ago")).toBeTruthy();
    });
  });

  it("each tab opens its own screen, and the current one is marked", () => {
    const onPick = vi.fn();
    render(<parts.Tabs current="stats" onPick={onPick} />);
    for (const id of SCREENS) fireEvent.click(button(SCREEN_NAMES[id]));
    expect(onPick.mock.calls).toEqual(SCREENS.map((id) => [id]));
    expect(SCREENS.filter((id) => button(SCREEN_NAMES[id]).getAttribute("aria-current") === "page")).toEqual(["stats"]);
  });

  const { music } = its;
  if (music) {
    it.each(music.on)("the small music control on %s plays and pauses", (part) => {
      show(part);
      expect(press(music.name)).toEqual([["togglePlay"]]);
    });
  }
});

it("a recent run in Green Room runs its tile again, but never one that needs a hold", () => {
  const { Deck } = LOOK_PARTS["green-room"];
  const { media, pomodoro, stats, deck } = SAMPLE;
  render(<Deck {...{ media, pomodoro, stats }} deck={{ ...deck, recent: ["Terminal", "Shut down"] }} actions={spies()} />);
  const recent = within(screen.getByRole("group", { name: "Recently run" }));
  expect(recent.queryByRole("button", { name: "Shut down" })).toBeNull();
  fireEvent.click(recent.getByRole("button", { name: "Terminal" }));
  expect(calls).toEqual([["runTile", "terminal"]]);
});

it("Mono names only the open page when the names do not all fit, and steps through them", () => {
  const { Deck } = LOOK_PARTS.mono;
  const { media, pomodoro, stats, deck } = SAMPLE;
  const pages = Array.from({ length: 8 }, (_, i) => ({ name: `Everyday ${i + 1}`, tiles: deck.tiles }));
  const show = (page: number) => render(<Deck {...{ media, pomodoro, stats }} deck={{ ...deck, pages, page }} actions={spies()} />);
  const { unmount } = show(2);
  expect(screen.getByRole("status").textContent).toBe("Everyday 33 of 8");
  noButton("Everyday 1");
  expect(press("Previous page")).toEqual([["showDeckPage", 1]]);
  expect(press("Next page")).toEqual([["showDeckPage", 3]]);
  unmount();
  show(7);
  expect(button("Next page").disabled).toBe(true);
});
