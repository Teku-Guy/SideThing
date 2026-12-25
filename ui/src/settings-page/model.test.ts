import { describe, expect, it } from "vitest";
import { CONFIRM_AFTER_MS, groupCount, groupOf, groupTurn, scrollFor, startPage, stepPage, type PageEvent, type PageState, type Row } from "./model";

const ROWS: Row[] = [
  { id: "look", label: "Look", options: ["Green Room", "Mono", "Aurora"], opens: "page" },
  { id: "wait", label: "Always-on", options: ["Off", "1 min", "5 min"], opens: "inline" },
  { id: "brightness", label: "Brightness", options: ["10%", "50%", "100%"], opens: "inline", clamps: true },
  { id: "mode", label: "Mode", options: ["Dark", "Light"], opens: "inline" },
];
const run = (state: PageState, ...events: PageEvent[]) =>
  events.reduce((result, event) => stepPage(ROWS, result.state, event, 0), { state, close: false });
const start = () => startPage(ROWS, { look: 0, wait: 0, brightness: 1, mode: 0 });
const turn = (steps: number): PageEvent => ({ type: "turn", steps });
const press: PageEvent = { type: "press" };
const back: PageEvent = { type: "back" };
const leave: PageEvent = { type: "leave" };
const touch = (steps: number): PageEvent => ({ type: "step", steps });
const tap = (row: number): PageEvent => ({ type: "tapRow", row });

describe("the Settings page", () => {
  it("moves between rows on a turn and stops at the ends", () => {
    expect(run(start(), turn(1)).state.row).toBe(1);
    expect(run(start(), turn(-1)).state.row).toBe(0);
    expect(run(start(), turn(9)).state.row).toBe(3);
  });

  it("counts every turn on the list, and says which end it ran into", () => {
    expect(run(start(), turn(-1)).state).toMatchObject({ row: 0, turns: 1, bumped: -1 });
    expect(run(start(), turn(-1), turn(1)).state).toMatchObject({ row: 1, turns: 2, bumped: 0 });
    // Reaching the end is not running into it.
    expect(run(start(), turn(9)).state).toMatchObject({ row: 3, bumped: 0 });
    expect(run(start(), turn(9), turn(1)).state).toMatchObject({ row: 3, turns: 2, bumped: 1 });
  });

  it("changes a short row in place, at once, and wraps round", () => {
    const edited = run(start(), turn(1), press, turn(1));
    expect(edited.state.values.wait).toBe(1);
    expect(edited.state.mode).toBe("editing");
    expect(run(edited.state, turn(2)).state.values.wait).toBe(0);
    expect(run(edited.state, press).state.mode).toBe("list");
  });

  it("keeps what the dial changed on a press, Done, the Back on the screen or a tap, and undoes it on the hardware back", () => {
    const edited = run(start(), turn(1), press, turn(1));
    for (const keep of [press, leave, tap(1), tap(0), tap(3)]) expect(run(edited.state, keep).state.values.wait).toBe(1);
    expect(run(edited.state, leave)).toMatchObject({ close: false, state: { mode: "list", row: 1 } });
    expect(run(edited.state, back)).toMatchObject({ close: false, state: { mode: "list", row: 1, values: { wait: 0 } } });
    // A kept change is what the next edit goes back to.
    expect(run(edited.state, press, press, turn(1), back).state.values.wait).toBe(1);
  });

  it("keeps what a finger changed, whatever is pressed after it", () => {
    const touched = run(start(), tap(1), touch(1));
    expect(touched.state).toMatchObject({ mode: "editing", values: { wait: 1 } });
    for (const after of [press, leave, back, tap(1), tap(2)]) expect(run(touched.state, after).state.values.wait).toBe(1);
    // The dial after the finger is a try again, and only that part is undone.
    expect(run(touched.state, turn(1), back).state.values.wait).toBe(1);
    // The finger after the dial means the value it lands on.
    expect(run(start(), turn(1), press, turn(1), touch(1), back).state.values.wait).toBe(2);
  });

  it("steps by touch round and round, or to the ends of a row that clamps", () => {
    expect(run(start(), tap(1), touch(-1)).state.values.wait).toBe(2);
    expect(run(start(), tap(2), touch(1), touch(1)).state.values.brightness).toBe(2);
    // There is nothing to step on the list or on a row's own page.
    expect(run(start(), touch(1)).state).toEqual(start());
    const onPage = run(start(), press).state;
    expect(run(onPage, touch(1)).state).toEqual(onPage);
  });

  it("switches a row of two choices on one press, hold or tap, without opening it", () => {
    for (const once of [[turn(3), press], [turn(3), { type: "hold" } as const], [tap(3)]]) {
      const switched = run(start(), ...once);
      expect(switched.state).toMatchObject({ mode: "list", row: 3, values: { mode: 1 } });
      expect(run(switched.state, once.at(-1)!).state.values.mode).toBe(0);
      // It was not a try: back closes the page and leaves it switched.
      expect(run(switched.state, back)).toMatchObject({ close: true, state: { values: { mode: 1 } } });
    }
    // From another row that is being edited, whose change is kept.
    expect(run(start(), tap(1), turn(1), tap(3)).state).toMatchObject({ mode: "list", row: 3, values: { wait: 1, mode: 1 } });
  });

  it("undoes only the row being edited after moving straight from one to another", () => {
    const moved = run(start(), tap(1), turn(1), tap(2), turn(1), back);
    expect(moved.state.values).toEqual({ look: 0, wait: 1, brightness: 1, mode: 0 });
  });

  it("treats a hold of the dial exactly as a press", () => {
    const hold: PageEvent = { type: "hold" };
    const states = [start(), run(start(), press, turn(2)).state, run(start(), turn(1), press, turn(1)).state];
    for (const state of states) expect(run(state, hold)).toEqual(run(state, press));
  });

  it("turns by a group of eight, round and round, landing in a shorter last group", () => {
    expect([groupCount(8), groupCount(14), groupCount(0)]).toEqual([1, 2, 1]);
    expect([groupOf(7, 14), groupOf(8, 14), groupOf(99, 14)]).toEqual([0, 1, 1]);
    expect(groupTurn(3, 14, 1)).toBe(8);
    expect(groupTurn(7, 14, 1)).toBe(6);
    expect(groupTurn(13, 14, 1)).toBe(-8);
    expect(groupTurn(0, 14, -1)).toBe(8);
    expect(groupTurn(2, 8, 1)).toBe(0);
  });

  it("stops at the ends of a row that clamps", () => {
    const top = run(start(), turn(2), press, turn(5));
    expect(top.state.values.brightness).toBe(2);
    expect(run(top.state, turn(-9)).state.values.brightness).toBe(0);
  });

  it("only changes a long row on a press, and back leaves it as it was", () => {
    const pointing = run(start(), press, turn(2));
    expect(pointing.state.pointer).toBe(2);
    expect(pointing.state.values.look).toBe(0);
    expect(run(pointing.state, back).state.values.look).toBe(0);
    expect(run(pointing.state, back).state.mode).toBe("list");
    expect(run(pointing.state, leave)).toMatchObject({ close: false, state: { mode: "list", values: { look: 0 } } });
    const chosen = run(pointing.state, press);
    expect(chosen.state.values.look).toBe(2);
    expect(chosen.state.mode).toBe("list");
  });

  it("opens a row's page pointing at its current value", () => {
    const state = startPage(ROWS, { look: 1 });
    expect(run(state, press).state.pointer).toBe(1);
  });

  it("closes only when back is pressed on the list", () => {
    expect(run(start(), back).close).toBe(true);
    expect(run(start(), leave).close).toBe(true);
    expect(run(start(), press, back).close).toBe(false);
  });

  it("takes touches: a row opens, a choice is chosen", () => {
    const opened = run(start(), { type: "tapRow", row: 0 });
    expect(opened.state.mode).toBe("editing");
    const chosen = run(opened.state, { type: "tapOption", option: 1 });
    expect(chosen.state.values.look).toBe(1);
    expect(chosen.state.mode).toBe("list");
    expect(run(start(), { type: "tapRow", row: 7 }).state).toEqual(start());
    expect(run(opened.state, { type: "tapOption", option: 9 }).state.values.look).toBe(0);
  });

  it("lets touch leave a row edited in place, and move straight to another", () => {
    const editing = run(start(), { type: "tapRow", row: 1 });
    expect(editing.state).toMatchObject({ row: 1, mode: "editing" });
    expect(run(editing.state, { type: "tapRow", row: 1 }).state.mode).toBe("list");
    expect(run(editing.state, { type: "tapRow", row: 2 }).state).toMatchObject({ row: 2, mode: "editing" });
    // On a row's own page the list is not there to tap.
    const onPage = run(start(), press);
    expect(run(onPage.state, { type: "tapRow", row: 1 }).state).toEqual(onPage.state);
  });

  it("wraps backwards, moves several steps at once, and wraps the pointer on a page", () => {
    expect(run(start(), turn(1), press, turn(-1)).state.values.wait).toBe(2);
    expect(run(start(), turn(1), press, turn(4)).state.values.wait).toBe(1);
    expect(run(start(), press, turn(-1)).state.pointer).toBe(2);
    expect(run(start(), press, turn(4)).state.pointer).toBe(1);
  });

  it("keeps the same values object when nothing changed, so callers can tell", () => {
    const state = start();
    expect(run(state, turn(1)).state.values).toBe(state.values);
    expect(run(state, press).state.values).toBe(state.values);
    expect(run(state, turn(1), press, back).state.values).toBe(state.values);
    expect(run(state, turn(1), press, turn(1)).state.values).not.toBe(state.values);
  });

  it("starts safely from values that are missing or out of range", () => {
    expect(startPage(ROWS, { look: 99, mode: -3 }).values).toEqual({ look: 2, wait: 0, brightness: 0, mode: 0 });
    expect(run(start(), turn(Number.NaN)).state).toEqual(start());
  });

  describe("a row that asks first", () => {
    const rows: Row[] = [...ROWS, { id: "reset", label: "Reset", options: [], opens: "confirm", restores: { look: 0, mode: 0 } }];
    /** Each event at a time of its own, in ms. */
    const at = (state: PageState, ...events: [number, PageEvent][]) => events.reduce((now, [ms, event]) => stepPage(rows, now, event, ms).state, state);
    const list = { ...startPage(rows, { look: 2, wait: 0, brightness: 1, mode: 1 }), row: 4 };
    const asked = at(list, [1000, press]);
    const later = 1000 + CONFIRM_AFTER_MS;

    it("does it only on a press after the question", () => {
      expect(asked).toMatchObject({ mode: "editing", row: 4 });
      expect(asked.values).toBe(list.values);
      expect(at(asked, [later, press])).toMatchObject({ mode: "list", row: 4, values: { look: 0, wait: 0, brightness: 1, mode: 0 } });
      expect(at(list, [1000, tap(4)], [later, press]).values).toMatchObject({ look: 0, mode: 0 });
    });

    it("does not take a fast second press for an answer, and goes on asking", () => {
      for (const again of [press, { type: "hold" } as const]) expect(at(asked, [1150, again], [later - 1, again])).toEqual(asked);
      expect(at(asked, [1150, press], [later, press]).values).toMatchObject({ look: 0, mode: 0 });
    });

    it("takes back, leaving, a turn, a second tap and another row for a no", () => {
      for (const no of [back, leave, tap(4)]) {
        expect(at(asked, [later, no])).toMatchObject({ mode: "list", row: 4 });
        expect(at(asked, [later, no]).values).toBe(list.values);
      }
      expect(at(asked, [later, turn(-1)])).toMatchObject({ mode: "list", row: 3 });
      expect(at(asked, [later, turn(1)])).toMatchObject({ mode: "list", row: 4, bumped: 1 });
      expect(at(asked, [later, tap(1)]).values).toBe(list.values);
    });

    it("does not ask when there is nothing to reset", () => {
      const clean = at(asked, [later, press]);
      for (const event of [press, tap(4)]) {
        expect(at(clean, [9000, event])).toMatchObject({ mode: "list", row: 4 });
        expect(at(clean, [9000, event]).values).toBe(clean.values);
      }
    });
  });

  it("scrolls only when it must, by whole rows, and keeps one row of context round the selected one", () => {
    const [whole, pitch, count] = [6, 64, 8];
    const seen = (row: number, from: number) => scrollFor(row, count, from, whole, pitch) / pitch;
    expect([0, 1, 2, 3, 4].map((row) => seen(row, 0))).toEqual([0, 0, 0, 0, 0]);
    expect([seen(5, 0), seen(6, 64), seen(7, 128)]).toEqual([1, 2, 2]);
    // Coming back up it stays put until the row above would be cut off.
    expect([seen(3, 128), seen(2, 128), seen(0, 64)]).toEqual([2, 1, 0]);
    // From wherever a finger left it, the selected row comes back whole.
    expect([seen(0, 128), seen(7, 0), seen(3, 70)]).toEqual([0, 2, 1]);
    for (let row = 0, at = 0; row < 40; row++) {
      at = scrollFor(row, 40, at, whole, pitch);
      expect(at % pitch).toBe(0);
      expect(at).toBeLessThanOrEqual(Math.max(0, row - 1) * pitch);
      expect(at + whole * pitch).toBeGreaterThanOrEqual(Math.min(40, row + 2) * pitch);
    }
    // Everything fits: it never scrolls.
    expect(scrollFor(2, 3, 0, whole, pitch)).toBe(0);
  });
});
