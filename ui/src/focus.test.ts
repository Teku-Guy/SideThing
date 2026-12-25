import { describe, expect, it } from "vitest";
import { DECK_TILES } from "./data/deck";
import { PRESETS } from "./data/pomodoro";
import {
  HIGHLIGHT_REST_MS,
  NO_FOCUS,
  pressMoved,
  QUESTION_REST_MS,
  restMs,
  SCRUB_REST_MS,
  SETUP_STOPS,
  START_INDEX,
  startFocus,
  stepFocus,
  type FocusEvent,
  type FocusResult,
  type FocusState,
  type Surface,
} from "./focus";

const surface = (over: Partial<Surface> = {}): Surface => ({
  screen: "now",
  // As the sample deck: eight tiles, the last two of which need a hold.
  tiles: [{}, {}, {}, {}, {}, {}, { hold: true }, { hold: true }],
  pcOn: true,
  hasTrack: true,
  timerSetup: false,
  notice: null,
  undoable: false,
  covered: false,
  ...over,
});
const now = surface();
const deck = surface({ screen: "deck" });
const pomodoro = surface({ screen: "pomodoro" });
const stats = surface({ screen: "stats" });
const at = (index: number): FocusState => ({ ...NO_FOCUS, index });
const onPreset = (preset: number): FocusState => ({ ...NO_FOCUS, preset });
const scrubbing: FocusState = { ...NO_FOCUS, scrubbing: true };
const holding: FocusState = { ...at(7), holding: true };
const nothing = { do: "nothing" };

/** Plays events one after another and returns the last state and every result that asked for something. */
function play(on: Surface, from: FocusState, ...events: FocusEvent[]) {
  let state = from;
  const did: FocusResult[] = [];
  for (const event of events) {
    const step = stepFocus(on, state, event);
    state = step.state;
    if (step.result.do !== "nothing") did.push(step.result);
  }
  return { state, did };
}
const turn = (steps: number): FocusEvent => ({ type: "turn", steps });
const shortPress: FocusEvent[] = [{ type: "pressDown" }, { type: "pressUp" }, { type: "press" }];

describe("the volume screens", () => {
  it.each([["now", now], ["stats", stats]])("a turn on %s is the volume and highlights nothing", (_name, on) => {
    expect(stepFocus(on, NO_FOCUS, turn(2))).toEqual({ state: NO_FOCUS, result: { do: "volumeBy", share: 0.1 } });
    expect(stepFocus(on, NO_FOCUS, turn(-1)).result).toEqual({ do: "volumeBy", share: -0.05 });
  });

  it.each([["now", now], ["stats", stats]])("a press on %s plays or pauses, once", (_name, on) => {
    expect(play(on, NO_FOCUS, ...shortPress)).toEqual({ state: NO_FOCUS, did: [{ do: "togglePlay" }] });
  });

  it("a press with no track does nothing", () => {
    expect(play(surface({ hasTrack: false }), NO_FOCUS, ...shortPress).did).toEqual([]);
  });

  it("a hold opens Settings", () => {
    expect(play(now, NO_FOCUS, { type: "pressDown" }, { type: "hold" }, { type: "pressUp" }).did).toEqual([{ do: "openSettings" }]);
  });

  it("ignores a turn of nothing or of an odd number", () => {
    for (const steps of [0, NaN, Infinity, 0.4]) expect(stepFocus(now, NO_FOCUS, turn(steps)).result).toEqual(nothing);
  });
});

describe("scrubbing", () => {
  it("a tap on the bar gives the dial to the track, five seconds a step", () => {
    const { state, did } = play(now, NO_FOCUS, { type: "tapBar" }, turn(1), turn(-3));
    expect(state).toEqual(scrubbing);
    expect(did).toEqual([{ do: "seekBy", seconds: 5 }, { do: "seekBy", seconds: -15 }]);
  });

  it.each([
    ["the PC is off", { pcOn: false }],
    ["there is no track", { hasTrack: false }],
    ["something is over the screen", { covered: true }],
    ["a phase has just begun", { notice: "turn" as const }],
    ["another screen is up", { screen: "stats" as const }],
  ])("a tap does nothing when %s", (_why, over) => {
    expect(stepFocus(surface(over), NO_FOCUS, { type: "tapBar" })).toEqual({ state: NO_FOCUS, result: nothing });
  });

  it.each(["timeout", "back", "screenChange", "touch"] as const)("%s ends it, and a turn is the volume again", (type) => {
    const { state, did } = play(now, scrubbing, { type }, turn(1));
    expect(state).toEqual(NO_FOCUS);
    expect(did).toEqual([{ do: "volumeBy", share: 0.05 }]);
  });

  it("a press only ends it, and the next press plays or pauses", () => {
    expect(play(now, scrubbing, ...shortPress)).toEqual({ state: NO_FOCUS, did: [] });
    expect(play(now, scrubbing, ...shortPress, ...shortPress).did).toEqual([{ do: "togglePlay" }]);
  });

  it("a hold still opens Settings", () => {
    expect(stepFocus(now, scrubbing, { type: "hold" }).result).toEqual({ do: "openSettings" });
  });
});

describe("the deck", () => {
  it("the first step right lands on the first tile and the first step left on the last", () => {
    expect(stepFocus(deck, NO_FOCUS, turn(1))).toEqual({ state: at(0), result: nothing });
    expect(stepFocus(deck, NO_FOCUS, turn(3)).state).toEqual(at(2));
    expect(stepFocus(deck, NO_FOCUS, turn(-1)).state).toEqual(at(7));
  });

  it("moves in reading order and wraps at both ends", () => {
    expect(play(deck, NO_FOCUS, turn(1), turn(1), turn(1)).state).toEqual(at(2));
    expect(stepFocus(deck, at(7), turn(1)).state).toEqual(at(0));
    expect(stepFocus(deck, at(0), turn(-1)).state).toEqual(at(7));
    expect(stepFocus(deck, at(1), turn(-19)).state).toEqual(at(6));
  });

  it("never goes past the tiles a look draws", () => {
    const long = surface({ screen: "deck", tiles: Array.from({ length: 12 }, () => ({})) });
    expect(stepFocus(long, at(DECK_TILES - 1), turn(1)).state).toEqual(at(0));
  });

  it("a press runs the highlighted tile once and keeps the highlight", () => {
    expect(play(deck, at(2), ...shortPress)).toEqual({ state: at(2), did: [{ do: "runTile", index: 2 }] });
  });

  it("with no highlight a press highlights the first tile, runs nothing and leaves the music alone", () => {
    expect(play(deck, NO_FOCUS, ...shortPress)).toEqual({ state: at(0), did: [] });
    expect(play(deck, NO_FOCUS, ...shortPress, ...shortPress).did).toEqual([{ do: "runTile", index: 0 }]);
    for (const over of [{ tiles: [] }, { covered: true }]) {
      expect(play(surface({ screen: "deck", ...over }), NO_FOCUS, ...shortPress)).toEqual({ state: NO_FOCUS, did: [] });
    }
  });

  it("a touch takes the highlight away, but not from a tile the dial is holding", () => {
    expect(stepFocus(deck, at(3), { type: "touch" })).toEqual({ state: NO_FOCUS, result: nothing });
    expect(stepFocus(deck, holding, { type: "touch" })).toEqual({ state: holding, result: nothing });
  });

  it("holding a tile that needs a hold is the tile's, not Settings'", () => {
    const { state, did } = play(deck, at(7), { type: "pressDown" }, { type: "hold" }, { type: "pressUp" });
    expect(did).toEqual([{ do: "holdStart", index: 7 }, { do: "holdEnd" }]);
    expect(state).toEqual(at(7));
  });

  it("a short press on such a tile starts and cancels its hold and never runs it", () => {
    expect(play(deck, at(7), ...shortPress).did).toEqual([{ do: "holdStart", index: 7 }, { do: "holdEnd" }]);
  });

  it("holding any other tile, or none, opens Settings", () => {
    for (const from of [at(2), NO_FOCUS]) {
      expect(play(deck, from, { type: "pressDown" }, { type: "hold" }, { type: "pressUp" }).did).toEqual([{ do: "openSettings" }]);
    }
  });

  it("a turn during a hold moves nothing", () => {
    expect(stepFocus(deck, holding, turn(1))).toEqual({ state: holding, result: nothing });
  });

  it("turning onto a held-only tile with the dial already down neither runs it nor opens Settings", () => {
    expect(play(deck, at(5), { type: "pressDown" }, turn(1), { type: "hold" }, { type: "pressUp" }).did).toEqual([]);
    expect(play(deck, at(5), { type: "pressDown" }, turn(1), { type: "pressUp" }, { type: "press" }).did).toEqual([]);
  });

  it("a timeout during a hold is ignored, so the hold can finish", () => {
    expect(stepFocus(deck, holding, { type: "timeout" })).toEqual({ state: holding, result: nothing });
  });

  it("Back cancels a hold first, and letting go afterwards does nothing", () => {
    const { state, did } = play(deck, holding, { type: "back" }, { type: "hold" }, { type: "pressUp" }, { type: "press" });
    expect(did).toEqual([{ do: "holdEnd" }]);
    expect(state).toEqual(at(7));
  });

  it("leaving the screen cancels a hold and drops the highlight", () => {
    expect(stepFocus(stats, holding, { type: "screenChange" })).toEqual({ state: NO_FOCUS, result: { do: "holdEnd" } });
    expect(stepFocus(stats, at(3), { type: "screenChange" })).toEqual({ state: NO_FOCUS, result: nothing });
  });

  it("back drops the highlight for good", () => {
    const { state } = stepFocus(deck, at(3), { type: "back" });
    expect(state).toEqual(NO_FOCUS);
    expect(play(deck, state, ...shortPress).state).toEqual(at(0));
  });

  it("keeps the highlight when the count changes only if its tile is still there", () => {
    const short = surface({ screen: "deck", tiles: [{}, {}] });
    expect(stepFocus(short, at(1), { type: "countChanged" }).state).toEqual(at(1));
    expect(stepFocus(short, at(2), { type: "countChanged" }).state).toEqual(NO_FOCUS);
    expect(stepFocus(short, holding, { type: "countChanged" })).toEqual({ state: NO_FOCUS, result: { do: "holdEnd" } });
  });

  it("with no tiles there is nothing to select, so the dial is the volume", () => {
    const empty = surface({ screen: "deck", tiles: [] });
    expect(stepFocus(empty, NO_FOCUS, turn(1))).toEqual({ state: NO_FOCUS, result: { do: "volumeBy", share: 0.05 } });
  });
});

describe("the Pomodoro screen", () => {
  it("a turn goes through the three controls and wraps", () => {
    expect(play(pomodoro, NO_FOCUS, turn(1), turn(1)).state).toEqual(at(1));
    expect(stepFocus(pomodoro, at(2), turn(1)).state).toEqual(at(0));
    expect(stepFocus(pomodoro, NO_FOCUS, turn(-1)).state).toEqual(at(2));
  });

  it("a press uses the highlighted control", () => {
    const controls = [0, 1, 2].map((index) => play(pomodoro, at(index), ...shortPress).did);
    expect(controls).toEqual([
      [{ do: "activate", control: "toggle" }],
      [{ do: "activate", control: "skip" }],
      [{ do: "activate", control: "stop" }],
    ]);
  });

  it("with no highlight a press starts or pauses the timer, and a hold opens Settings", () => {
    expect(play(pomodoro, NO_FOCUS, ...shortPress).did).toEqual([{ do: "togglePomodoro" }]);
    expect(stepFocus(pomodoro, at(1), { type: "hold" }).result).toEqual({ do: "openSettings" });
  });

  it("works with the PC off too, because the timer does", () => {
    expect(stepFocus(surface({ screen: "pomodoro", pcOn: false }), NO_FOCUS, turn(1)).state).toEqual(at(0));
  });
});

describe("the Pomodoro screen before a session", () => {
  const setup = surface({ screen: "pomodoro", timerSetup: true });
  const home = at(START_INDEX);
  const open = (setting: "work" | "break"): FocusState => ({ ...at(setting === "work" ? 0 : 1), setting });

  it("begins on Start, so one press starts a session", () => {
    expect(startFocus(setup)).toEqual(home);
    expect(SETUP_STOPS[START_INDEX]).toBe("start");
    expect(play(setup, home, ...shortPress)).toEqual({ state: NO_FOCUS, did: [{ do: "startSession" }] });
    // Also in the moment before the state has heard that this screen is up.
    expect(play(setup, NO_FOCUS, ...shortPress).did).toEqual([{ do: "startSession" }]);
  });

  it("a turn goes over the presets, work, the break and Start, stops at both ends, and changes nothing", () => {
    const row = [onPreset(0), onPreset(1), onPreset(2), at(0), at(1), home];
    // One step at a time, back from Start and then on again, with two steps too many at each end.
    const walk = (from: FocusState, step: number, count: number) => Array.from({ length: count }, () => (from = stepFocus(setup, from, turn(step)).state));
    expect(walk(home, -1, 7)).toEqual([...row.slice(0, -1).reverse(), row[0], row[0]]);
    expect(walk(onPreset(0), 1, 7)).toEqual([...row.slice(1), home, home]);
    // Many steps at once.
    for (const [from, steps, to] of [[home, 1, home], [home, -99, onPreset(0)], [onPreset(1), 99, home], [at(0), -2, onPreset(1)], [NO_FOCUS, -1, at(1)]] as const) {
      expect(stepFocus(setup, from, turn(steps))).toEqual({ state: to, result: nothing });
    }
  });

  it("a press on a preset uses it and lands on Start, so the next one starts", () => {
    PRESETS.forEach(({ id }, preset) => {
      expect(play(setup, onPreset(preset), ...shortPress)).toEqual({ state: home, did: [{ do: "usePreset", id }] });
    });
    expect(play(setup, home, turn(-4), ...shortPress, ...shortPress)).toEqual({ state: NO_FOCUS, did: [{ do: "usePreset", id: "long" }, { do: "startSession" }] });
  });

  it("a touch on a preset uses it, closes an open length and takes the highlight home, before a session only", () => {
    const tap: FocusEvent = { type: "tapPreset", id: "short" };
    for (const from of [home, open("work"), open("break"), onPreset(0)]) expect(stepFocus(setup, from, tap)).toEqual({ state: home, result: { do: "usePreset", id: "short" } });
    expect(stepFocus(pomodoro, at(1), tap)).toEqual({ state: at(1), result: nothing });
  });

  it("a highlight on a preset goes home when it is left alone, by Back, by a touch and when something comes over it", () => {
    expect(restMs(onPreset(0))).toBe(HIGHLIGHT_REST_MS);
    for (const type of ["timeout", "back", "touch", "screenChange"] as const) expect(stepFocus(setup, onPreset(1), { type })).toEqual({ state: home, result: nothing });
    for (const type of ["timeout", "screenChange"] as const) expect(stepFocus(stats, onPreset(1), { type }).state).toMatchObject({ index: null, preset: null });
    expect(stepFocus(setup, onPreset(1), { type: "hold" }).result).toEqual({ do: "openSettings" });
    expect(stepFocus(setup, onPreset(1), { type: "countChanged" }).state).toEqual(onPreset(1));
  });

  it("a press opens a length, a turn sets it by its own step, and a press keeps it and goes on", () => {
    const work = play(setup, at(0), ...shortPress);
    expect(work).toEqual({ state: open("work"), did: [] });
    expect(play(setup, work.state, turn(2), turn(-1))).toEqual({ state: open("work"), did: [{ do: "adjustLength", which: "work", deltaMin: 10 }, { do: "adjustLength", which: "work", deltaMin: -5 }] });
    expect(play(setup, work.state, ...shortPress)).toEqual({ state: at(1), did: [] });
    const rest = play(setup, at(1), ...shortPress);
    expect(rest.state).toEqual(open("break"));
    expect(play(setup, rest.state, turn(5)).did).toEqual([{ do: "adjustLength", which: "break", deltaMin: 5 }]);
    expect(play(setup, rest.state, ...shortPress).state).toEqual(home);
  });

  it("presses alone go from work to a running session", () => {
    const { state, did } = play(setup, home, turn(-2), ...shortPress, turn(1), ...shortPress, ...shortPress, turn(5), ...shortPress, ...shortPress);
    expect(did).toEqual([{ do: "adjustLength", which: "work", deltaMin: 5 }, { do: "adjustLength", which: "break", deltaMin: 5 }, { do: "startSession" }]);
    expect(state).toEqual(NO_FOCUS);
  });

  it("Back closes a length where it is, and then takes the highlight home", () => {
    expect(play(setup, open("break"), { type: "back" })).toEqual({ state: at(1), did: [] });
    expect(play(setup, at(1), { type: "back" })).toEqual({ state: home, did: [] });
  });

  it("a touch opens a length, closes it again, or goes over to the other", () => {
    const tap = (which: "work" | "break"): FocusEvent => ({ type: "tapLength", which });
    expect(stepFocus(setup, home, tap("break")).state).toEqual(open("break"));
    expect(stepFocus(setup, open("break"), tap("break")).state).toEqual(at(1));
    expect(stepFocus(setup, open("break"), tap("work")).state).toEqual(open("work"));
    expect(stepFocus(pomodoro, NO_FOCUS, tap("work")).state).toEqual(NO_FOCUS);
  });

  it("a finger on the minus or the plus leaves it open, and starts the wait again", () => {
    const { state } = stepFocus(setup, open("work"), { type: "touch" });
    expect(state).toEqual(open("work"));
    expect(state).not.toBe(open("work"));
    expect(stepFocus(setup, at(0), { type: "touch" }).state).toEqual(home);
  });

  it("left alone it closes, and the highlight is on Start where everybody sees it", () => {
    for (const from of [open("work"), at(1)]) expect(stepFocus(setup, from, { type: "timeout" }).state).toEqual(home);
    // Nothing changes any more, so no wait starts again.
    const rest = startFocus(setup);
    expect(stepFocus(setup, rest, { type: "timeout" }).state).toBe(rest);
  });

  it("a hold opens Settings, and coming to the screen or leaving it starts afresh", () => {
    expect(stepFocus(setup, open("work"), { type: "hold" }).result).toEqual({ do: "openSettings" });
    expect(stepFocus(setup, NO_FOCUS, { type: "screenChange" }).state).toEqual(home);
    expect(stepFocus(now, open("work"), { type: "screenChange" }).state).toEqual(NO_FOCUS);
    expect(stepFocus(pomodoro, at(START_INDEX), { type: "screenChange" }).state).toEqual(NO_FOCUS);
  });

  it("works with the PC off, and only on this screen with nothing over it", () => {
    expect(stepFocus({ ...setup, pcOn: false }, open("work"), turn(1)).result).toEqual({ do: "adjustLength", which: "work", deltaMin: 5 });
    for (const over of [{ covered: true }, { screen: "now" as const }]) expect(stepFocus({ ...setup, ...over }, NO_FOCUS, turn(1)).result).toEqual({ do: "volumeBy", share: 0.05 });
  });

  it("can be asked to start with a length open", () => {
    expect(startFocus(setup, { setting: "break" })).toEqual(open("break"));
    expect(startFocus(pomodoro, { setting: "break" })).toEqual(NO_FOCUS);
  });

  it("can be asked to start on a preset, where there is one, and an open length wins", () => {
    expect(startFocus(setup, { preset: 2, index: 0 })).toEqual(onPreset(2));
    expect(startFocus(setup, { preset: 1, setting: "work" })).toEqual(open("work"));
    for (const preset of [-1, 3, 0.5, NaN, null]) expect(startFocus(setup, { preset })).toEqual(home);
    for (const on of [pomodoro, now, { ...setup, covered: true }]) expect(startFocus(on, { preset: 1 })).toEqual(NO_FOCUS);
  });
});

describe("what the timer shows over the screens", () => {
  const SCREENS = ["now", "pomodoro", "deck"] as const;
  const dismiss = { turn: "dismissTurn", summary: "dismissSummary" } as const;

  it.each(["turn", "summary"] as const)("%s: a press, a slow press and Back put it away and do nothing else, on any screen", (notice) => {
    for (const screen of SCREENS) for (const over of [{}, { covered: true }, { pcOn: false }, { undoable: true }]) {
      const on = surface({ screen, notice, ...over });
      for (const from of [NO_FOCUS, at(1)]) {
        expect(play(on, from, ...shortPress)).toEqual({ state: NO_FOCUS, did: [{ do: dismiss[notice] }] });
        for (const type of ["back", "hold"] as const) expect(stepFocus(on, from, { type }).result).toEqual({ do: dismiss[notice] });
      }
    }
  });

  it("over a changeover the dial is the volume, and over the summary nothing", () => {
    expect(stepFocus(surface({ screen: "deck", notice: "turn" }), NO_FOCUS, turn(1))).toEqual({ state: NO_FOCUS, result: { do: "volumeBy", share: 0.05 } });
    expect(stepFocus(surface({ notice: "turn", pcOn: false }), NO_FOCUS, turn(1)).result).toEqual(nothing);
    expect(stepFocus(surface({ notice: "summary" }), NO_FOCUS, turn(1)).result).toEqual(nothing);
  });

  const asked = surface({ screen: "pomodoro", notice: "stop" });

  it("the Stop question begins on Stop, a turn goes to the other answer, and a press takes it", () => {
    expect(play(asked, NO_FOCUS, ...shortPress).did).toEqual([{ do: "confirmStop" }]);
    for (const steps of [1, -1, 3]) expect(play(asked, NO_FOCUS, turn(steps), ...shortPress).did).toEqual([{ do: "cancelStop" }]);
    expect(play(asked, NO_FOCUS, turn(1), turn(1), ...shortPress).did).toEqual([{ do: "confirmStop" }]);
    expect(play(asked, NO_FOCUS, turn(1), { type: "hold" }).did).toEqual([{ do: "cancelStop" }]);
  });

  it("Back and being left alone keep the session, also when a skip could be undone", () => {
    for (const type of ["back", "timeout"] as const) expect(stepFocus({ ...asked, undoable: true }, NO_FOCUS, { type }).result).toEqual({ do: "cancelStop" });
    expect([restMs(NO_FOCUS, "stop"), restMs(at(1), "turn"), restMs(at(1), "summary")]).toEqual([QUESTION_REST_MS, null, null]);
  });

  it("from the highlighted Stop it takes one press to be asked and another to stop", () => {
    expect(play(pomodoro, NO_FOCUS, turn(-1), ...shortPress).did).toEqual([{ do: "activate", control: "stop" }]);
    // The question is in front now.
    const { state } = stepFocus(asked, at(2), { type: "screenChange" });
    expect(play(asked, state, ...shortPress).did).toEqual([{ do: "confirmStop" }]);
  });
});

describe("when something else has the front", () => {
  it("with the PC off a turn does nothing and a press is the timer's", () => {
    for (const screen of ["now", "stats", "deck"] as const) {
      const off = surface({ screen, pcOn: false });
      expect(stepFocus(off, NO_FOCUS, turn(1))).toEqual({ state: NO_FOCUS, result: nothing });
      expect(play(off, NO_FOCUS, ...shortPress).did).toEqual([{ do: "togglePomodoro" }]);
    }
  });

  it("nothing on a covered screen can be selected, so a turn is the volume", () => {
    for (const screen of ["deck", "pomodoro"] as const) {
      const under = surface({ screen, covered: true });
      expect(stepFocus(under, NO_FOCUS, turn(1))).toEqual({ state: NO_FOCUS, result: { do: "volumeBy", share: 0.05 } });
    }
  });
});

describe("the wait", () => {
  it("is four seconds for scrubbing, fifteen for a highlight, and none during a hold", () => {
    expect(restMs(scrubbing)).toBe(SCRUB_REST_MS);
    expect(restMs(at(0))).toBe(HIGHLIGHT_REST_MS);
    expect(HIGHLIGHT_REST_MS).toBe(15_000);
    expect(restMs(holding)).toBeNull();
    expect(restMs(NO_FOCUS)).toBeNull();
  });

  it("starts again with every dial input, even one that leaves the state as it was", () => {
    const one = surface({ screen: "deck", tiles: [{}] });
    const before = at(0);
    expect(stepFocus(one, before, turn(1)).state).not.toBe(before);
    expect(stepFocus(one, before, { type: "pressDown" }).state).not.toBe(before);
    expect(stepFocus(one, before, { type: "press" }).state).not.toBe(before);
    expect(stepFocus(now, scrubbing, turn(1)).state).not.toBe(scrubbing);
  });
});

describe("a highlight that went by itself", () => {
  const timeout: FocusEvent = { type: "timeout" };

  it.each<[string, Surface, number, FocusResult]>([
    ["Stop", pomodoro, 2, { do: "activate", control: "stop" }],
    ["a tile", deck, 2, { do: "runTile", index: 2 }],
  ])("comes back to %s on the first press, which does nothing else", (_what, on, index, then) => {
    const gone = play(on, at(index), timeout);
    expect(gone.state.index).toBeNull();
    expect(restMs(gone.state)).toBeNull();
    expect(play(on, gone.state, ...shortPress)).toEqual({ state: at(index), did: [] });
    expect(play(on, gone.state, ...shortPress, ...shortPress).did).toEqual([then]);
  });

  it("does not come back after a turn, a touch, Back, another screen, or without its tile", () => {
    const gone = play(deck, at(5), timeout).state;
    for (const type of ["touch", "back", "screenChange"] as const) expect(stepFocus(deck, gone, { type }).state).toEqual(NO_FOCUS);
    expect(stepFocus(deck, gone, turn(1)).state).toEqual(at(0));
    expect(stepFocus(surface({ screen: "deck", tiles: [{}] }), gone, { type: "countChanged" }).state).toEqual(NO_FOCUS);
  });
});

describe("undoing a skip", () => {
  it("is what Back does on the Pomodoro screen", () => {
    expect(stepFocus({ ...pomodoro, undoable: true }, at(1), { type: "back" })).toEqual({ state: NO_FOCUS, result: { do: "undoTimer" } });
  });

  it("is not done where the timer is out of sight", () => {
    for (const over of [{ screen: "stats" as const }, { covered: true }]) {
      expect(stepFocus({ ...pomodoro, undoable: true, ...over }, NO_FOCUS, { type: "back" }).result).toEqual(nothing);
    }
  });
});

describe("pressMoved", () => {
  const press = (on: Surface, from: FocusState) => {
    const { state, result } = stepFocus(on, from, { type: "press" });
    return pressMoved(on, from, state, result);
  };

  it("is true when the next press would mean something else", () => {
    expect(press(pomodoro, at(1))).toBe(true);
    expect(press(pomodoro, at(2))).toBe(true);
    expect(press(deck, NO_FOCUS)).toBe(true);
    expect(press(deck, { ...NO_FOCUS, rested: 3 })).toBe(true);
    expect(press(now, scrubbing)).toBe(true);
    for (const notice of ["turn", "stop", "summary"] as const) expect(press(surface({ notice }), NO_FOCUS)).toBe(true);
    const setup = surface({ screen: "pomodoro", timerSetup: true });
    for (const from of [onPreset(0), at(0), at(START_INDEX), { ...at(0), setting: "work" as const }]) expect(press(setup, from)).toBe(true);
  });

  it("is false for a press that can be repeated", () => {
    for (const [on, from] of [[now, NO_FOCUS], [pomodoro, NO_FOCUS], [pomodoro, at(0)], [deck, at(2)], [deck, at(7)]] as const) {
      expect(press(on, from)).toBe(false);
    }
  });
});

describe("starting with a highlight or scrubbing", () => {
  it("is kept only where it fits", () => {
    expect(startFocus(deck, { index: 2 })).toEqual(at(2));
    expect(startFocus(now, { scrubbing: true })).toEqual(scrubbing);
    expect(startFocus(pomodoro, { index: 3 })).toEqual(NO_FOCUS);
    expect(startFocus(stats, { index: 0, scrubbing: true })).toEqual(NO_FOCUS);
    for (const index of [-1, 1.5, NaN, null]) expect(startFocus(deck, { index })).toEqual(NO_FOCUS);
    expect(startFocus(deck)).toEqual(NO_FOCUS);
  });
});
