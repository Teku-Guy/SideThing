// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS, PRESETS, presetStops } from "../data/pomodoro";
import { SAMPLE } from "../data/sample";
import type { DeckTile, Gpu, Media, PomodoroTimer } from "../data/types";
import type { Focus } from "../focus";
import { SCREEN_NAMES, SCREENS } from "../settings";
import { NO_ACTIONS, type Actions } from "../state/actions";
import { passTime, phaseOver, setupTimer, startTimer, stopTimer, toggleTimer } from "../state/timer";
import { LOOKS, type LookId } from "./ids";
import { LOOK_PARTS, type LookParts, type ScreenProps } from "./registry";

/** Every look draws its own controls, so each one's wiring is checked: the right action, once, and no other. */

/** Small play/pause controls on the other screens, by the name they have while music plays. */
const MUSIC: Partial<Record<LookId, { name: string; on: ("Pomodoro" | "Stats" | "Deck")[] }>> = {
  "green-room": { name: "Pause music", on: ["Pomodoro", "Stats", "Deck"] },
  bento: { name: "Pause Night Drive", on: ["Pomodoro", "Stats", "Deck"] },
};

/** The looks whose setup screen draws the three presets: all eight. A look left out has its preset cases as a todo. */
const WITH_PRESETS: LookId[] = ["green-room", "mono", "vinyl", "bento", "canvas", "aurora", "car-mode", "liquid"];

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

const timer = (over: Partial<PomodoroTimer>): PomodoroTimer => ({ ...SAMPLE.pomodoro, ...over });
/** No session, with these lengths. */
const setup = (workMin = 25, breakMin = 5) => setupTimer({ workMin, breakMin });
const dial = (over: Partial<Focus> = {}): Focus => ({ index: null, scrubbing: false, ...over });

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
  const show = (part: Exclude<keyof LookParts, "Tabs" | "Backdrop">, props: Partial<ScreenProps> = {}) => {
    const Screen = parts[part];
    const { media, pomodoro, stats, deck } = SAMPLE;
    return render(<Screen {...{ media, pomodoro, stats, deck }} actions={spies()} {...props} />);
  };

  describe("Pomodoro", () => {
    const lit = () => screen.getAllByRole("button").filter((one) => "focus" in one.dataset);

    it("before a session: shows both lengths and Start, and nothing of a session", () => {
      show("Pomodoro", { pomodoro: setup(90, 12), focus: dial({ index: 2 }) });
      expect(button("Work length").textContent).toContain("1 h 30 min");
      expect(button("Break length").textContent).toContain("12 min");
      expect(press("Start")).toEqual([["startSession"]]);
      expect(press("Work length")).toEqual([["openLength", "work"]]);
      expect(press("Break length")).toEqual([["openLength", "break"]]);
      for (const name of ["Longer", "Shorter", "Pause", "Resume", "Skip", "Stop"]) noButton(name);
      expect(screen.queryByText(/Round/)).toBeNull();
    });

    it.each([
      ["work", LIMITS.work.step],
      ["break", LIMITS.break.step],
    ] as const)("an open length (%s) has a minus and a plus of %i minutes, one pair at a time", (which, step) => {
      show("Pomodoro", { pomodoro: setup(), focus: dial({ index: which === "work" ? 0 : 1, setting: which }) });
      expect(press("Longer")).toEqual([["adjustLength", which, step]]);
      expect(press("Shorter")).toEqual([["adjustLength", which, -step]]);
      expect(button("Start").disabled).toBe(false);
    });

    it.each([
      // At its shortest a length can still go one step down: to no break, or to a stopwatch.
      ["work", LIMITS.work.min, LIMITS.break.max, undefined, false, false],
      ["work", LIMITS.work.max, LIMITS.break.min, undefined, false, true],
      ["break", LIMITS.work.max, LIMITS.break.min, undefined, false, false],
      ["break", LIMITS.work.min, LIMITS.break.max, undefined, false, true],
      ["break", 25, 5, "countdown", true, false],
      ["work", 25, 5, "stopwatch", true, false],
      // A stopwatch has no break to set.
      ["break", 25, 5, "stopwatch", true, true],
    ] as const)("switches the minus and the plus of %s off at the ends (%i and %i minutes, %s)", (setting, workMin, breakMin, kind, shorter, longer) => {
      show("Pomodoro", { pomodoro: setupTimer({ workMin, breakMin, kind }), focus: dial({ index: setting === "work" ? 0 : 1, setting }) });
      expect([button("Shorter").disabled, button("Longer").disabled]).toEqual([shorter, longer]);
    });

    it.each([
      ["countdown", "Break length", "Off", "Runs once, then stops"],
      ["stopwatch", "Work length", "No", "Counts up until you stop"],
    ] as const)("a %s is told by its length and by the line that says what it does", (kind, length, value, line) => {
      show("Pomodoro", { pomodoro: setupTimer({ workMin: 25, breakMin: 5, kind }) });
      expect(button(length).textContent).toContain(value);
      expect(document.body.textContent?.toLowerCase()).toContain(line.toLowerCase());
      expect(screen.queryAllByRole("button", { pressed: true })).toEqual([]);
    });

    it.each([
      ["countdown", "Timer", "25 min", "Runs once, then stops"],
      ["stopwatch", "Stopwatch", "", "Counts up until you stop"],
    ] as const)("a %s that runs says what it is, has Restart for Skip and no round", (kind, name, length, next) => {
      show("Pomodoro", { pomodoro: passTime(startTimer(setupTimer({ workMin: 25, breakMin: 5, kind })), 65) });
      const text = document.body.textContent ?? "";
      expect(text).toContain(name);
      expect(text).toContain(next);
      expect(text).not.toMatch(/Round|Next:/);
      if (length) expect(text).toContain(length);
      expect(text.replace(/\s/g, "")).toContain(kind === "stopwatch" ? "1:05" : "23:55");
      expect(press("Restart")).toEqual([["skipPhase"]]);
      expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    });

    it("puts the highlight on the stop or the control that the dial is on, and on no other", () => {
      for (const [pomodoro, names] of [[setup(), ["Work length", "Break length", "Start"]], [timer({}), ["Pause", "Skip", "Stop"]], [toggleTimer(timer({})), ["Resume", "Skip", "Stop"]]] as const) {
        names.forEach((name, index) => {
          const { unmount } = show("Pomodoro", { pomodoro, focus: dial({ index }) });
          expect(lit()).toEqual([button(name)]);
          unmount();
        });
      }
    });

    /** A test of the presets, or a todo while the look does not draw them. */
    const presetTest = (name: string, run: () => void) => (WITH_PRESETS.includes(look) ? it(name, run) : it.todo(name));

    presetTest("setup offers the three presets, each calls usePreset with its id, and the one that matches the lengths is marked (aria-pressed)", () => {
      const marked = (workMin: number, breakMin: number) => {
        const { unmount } = show("Pomodoro", { pomodoro: setup(workMin, breakMin), focus: dial({ index: 2 }) });
        const states = presetStops(setup()).map((stop) => {
          expect(button(stop.spoken).textContent).toContain(stop.label);
          expect(press(stop.spoken)).toEqual([["usePreset", stop.id]]);
          return button(stop.spoken).getAttribute("aria-pressed");
        });
        unmount();
        return states;
      };
      PRESETS.forEach(({ workMin, breakMin }, own) => expect(marked(workMin, breakMin)).toEqual(PRESETS.map((_, at) => String(at === own))));
      expect(marked(90, 12)).toEqual(["false", "false", "false"]);
    });

    presetTest("the highlight goes over the presets, in their order before the lengths, and they are gone during a session", () => {
      const names = presetStops(setup()).map((stop) => stop.spoken);
      names.forEach((name, preset) => {
        const { container, unmount } = show("Pomodoro", { pomodoro: setup(), focus: dial({ preset }) });
        expect(lit()).toEqual([button(name)]);
        expect(container.textContent).toContain("Press to use");
        unmount();
      });
      const { unmount } = show("Pomodoro", { pomodoro: setup(), focus: dial({ index: 0, setting: "work" }) });
      expect(lit().filter((one) => names.includes(one.getAttribute("aria-label") ?? ""))).toEqual([]);
      const row = [...names, "Work length", "Break length", "Start"].map(button);
      expect(screen.getAllByRole("button").filter((one) => row.includes(one as HTMLButtonElement))).toEqual(row);
      unmount();
      show("Pomodoro", { pomodoro: timer({}), focus: dial() });
      for (const name of names) noButton(name);
    });

    it("running: says the phase, the round, the time, when it ends and what is next", () => {
      const { container } = show("Pomodoro", { pomodoro: timer({ round: 3 }), focus: dial() });
      expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("37 minutes 42 seconds left");
      for (const words of ["Work", "Round 3", "37:42", "Ends 3:10 PM", "Next: Break · 10 min"]) expect(container.textContent).toContain(words);
      expect(press("Pause")).toEqual([["togglePomodoro"]]);
      expect(press("Skip")).toEqual([["skipPhase"]]);
      expect(press("Stop")).toEqual([["askStop"]]);
      for (const name of ["Start", "Work length", "Break length", "Longer", "Shorter"]) noButton(name);
    });

    it("in a break: says so", () => {
      const { container } = show("Pomodoro", { pomodoro: timer({ phase: "break", round: 3, leftSec: 300 }), focus: dial() });
      for (const words of ["Break", "Round 3", "5:00", "Next: Work · 50 min"]) expect(container.textContent).toContain(words);
    });

    it("paused: resumes, and names no time at which it ends", () => {
      const { container } = show("Pomodoro", { pomodoro: timer({ state: "paused", endsAt: "" }), focus: dial() });
      expect(press("Resume")).toEqual([["togglePomodoro"]]);
      expect(container.textContent).toContain("Paused");
      expect(container.textContent).not.toContain("Ends");
    });

    it("says that Back undoes a skip, and what the dial does before a session", () => {
      for (const [pomodoro, focus, hint] of [
        [timer({ phase: "break" }), dial({ undo: "skip" }), "Back to undo"],
        [setup(), dial({ index: 0, setting: "work" }), "Turn to set · press to keep"],
        [setup(), dial({ index: 2 }), "Turn to choose · press to start"],
      ] as const) {
        const { container, unmount } = show("Pomodoro", { pomodoro, focus });
        expect(container.textContent).toContain(hint);
        unmount();
      }
    });

    it("never writes a length that nobody knows as 0", () => {
      const { container } = show("Pomodoro", { pomodoro: timer({ workMin: 0, breakMin: 0 }) });
      expect(container.textContent).not.toMatch(/(Work|Break) ?0|\b0 min|NaN/);
    });

    it("holds the longest there is", () => {
      const { container } = show("Pomodoro", { pomodoro: timer({ workMin: 180, breakMin: 60, round: 12, leftSec: 10800 }) });
      expect(container.textContent).toMatch(/3:00\s*h/);
      expect(container.textContent).toContain("Round 12");
    });

    it("draws the same with the PC away, and never says that it is off when that is not known", () => {
      const { container, unmount } = show("Pomodoro", { pcOn: false, link: "unreachable" });
      expect(container.textContent).not.toContain("asleep");
      expect(press("Pause")).toEqual([["togglePomodoro"]]);
      unmount();
      expect(show("Pomodoro", { pcOn: false, link: "connecting" }).container.textContent).not.toMatch(/asleep|offline/);
    });
  });

  it("draws its Pomodoro screen in every state without breaking", () => {
    const rest = phaseOver(SAMPLE.pomodoro);
    for (const pomodoro of [setup(), setup(180, 60), timer({}), rest, toggleTimer(rest), stopTimer(SAMPLE.pomodoro), timer({ confirmStop: true }), timer({ workMin: 0, breakMin: 0 })]) {
      const { container, unmount } = show("Pomodoro", { pomodoro, focus: dial({ index: 0, setting: pomodoro.state === "setup" ? "work" : undefined }) });
      expect(container.textContent).not.toMatch(/NaN|undefined|null/);
      unmount();
    }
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

    it("opens the page that was tapped", () => {
      show("Deck", { deck });
      deck.pages.forEach(({ name }, index) => {
        expect(press(name)).toEqual([["showDeckPage", index]]);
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

  const music = MUSIC[look];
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
