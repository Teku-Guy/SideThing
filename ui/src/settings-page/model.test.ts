import { describe, expect, it } from "vitest";
import { groupCount, groupOf, groupTurn, scrollFor, startPage, stepPage, type PageEvent, type PageState, type Row } from "./model";

const ROWS: Row[] = [
  { id: "look", label: "Look", options: ["Green Room", "Mono", "Aurora"], opens: "page" },
  { id: "mode", label: "Mode", options: ["Dark", "Light"], opens: "inline" },
  { id: "brightness", label: "Brightness", options: ["10%", "50%", "100%"], opens: "inline", clamps: true },
];
const run = (state: PageState, ...events: PageEvent[]) =>
  events.reduce((result, event) => stepPage(ROWS, result.state, event), { state, close: false });
const start = () => startPage(ROWS, { look: 0, mode: 0, brightness: 1 });
const turn = (steps: number): PageEvent => ({ type: "turn", steps });
const press: PageEvent = { type: "press" };
const back: PageEvent = { type: "back" };

describe("the Settings page", () => {
  it("moves between rows on a turn and stops at the ends", () => {
    expect(run(start(), turn(1)).state.row).toBe(1);
    expect(run(start(), turn(-1)).state.row).toBe(0);
    expect(run(start(), turn(9)).state.row).toBe(2);
  });

  it("changes a short row in place, at once, and wraps round", () => {
    const edited = run(start(), turn(1), press, turn(1));
    expect(edited.state.values.mode).toBe(1);
    expect(edited.state.mode).toBe("editing");
    expect(run(edited.state, turn(1)).state.values.mode).toBe(0);
    expect(run(edited.state, press).state.mode).toBe("list");
  });

  it("keeps an in-place change on a press or a tap on its label, and undoes it on back", () => {
    const edited = run(start(), turn(1), press, turn(1));
    expect(run(edited.state, press).state.values.mode).toBe(1);
    expect(run(edited.state, { type: "tapRow", row: 1 }).state.values.mode).toBe(1);
    const undone = run(edited.state, back);
    expect(undone).toMatchObject({ close: false, state: { mode: "list", row: 1, values: { mode: 0 } } });
    // A kept change is what the next edit goes back to.
    expect(run(edited.state, press, press, turn(1), back).state.values.mode).toBe(1);
  });

  it("undoes only the row being edited after moving straight from one to another", () => {
    const moved = run(start(), { type: "tapRow", row: 1 }, turn(1), { type: "tapRow", row: 2 }, turn(1), back);
    expect(moved.state.values).toEqual({ look: 0, mode: 1, brightness: 1 });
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
    const chosen = run(pointing.state, press);
    expect(chosen.state.values.look).toBe(2);
    expect(chosen.state.mode).toBe("list");
  });

  it("opens a row's page pointing at its current value", () => {
    const state = startPage(ROWS, { look: 1, mode: 0, brightness: 0 });
    expect(run(state, press).state.pointer).toBe(1);
  });

  it("closes only when back is pressed on the list", () => {
    expect(run(start(), back).close).toBe(true);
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
    expect(run(start(), turn(1), press, turn(-1)).state.values.mode).toBe(1);
    expect(run(start(), turn(1), press, turn(3)).state.values.mode).toBe(1);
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
    expect(startPage(ROWS, { look: 99, mode: -3 }).values).toEqual({ look: 2, mode: 0, brightness: 0 });
    expect(run(start(), turn(Number.NaN)).state).toEqual(start());
  });

  it("asks before a row that resets, and does it only on the next press", () => {
    const rows: Row[] = [...ROWS, { id: "reset", label: "Reset", options: [], opens: "confirm", restores: { look: 0, mode: 0 } }];
    const step = (state: PageState, ...events: PageEvent[]) => events.reduce((now, event) => stepPage(rows, now, event).state, state);
    const list = { ...startPage(rows, { look: 2, mode: 1, brightness: 1 }), row: 3 };
    const asked = step(list, press);
    expect(asked).toMatchObject({ mode: "editing", row: 3 });
    expect(asked.values).toBe(list.values);
    // Back, a second tap on the row, a turn and another row all mean no.
    for (const no of [back, { type: "tapRow", row: 3 } as const]) {
      expect(step(asked, no)).toMatchObject({ mode: "list", row: 3 });
      expect(step(asked, no).values).toBe(list.values);
    }
    expect(step(asked, turn(-1))).toMatchObject({ mode: "list", row: 2 });
    expect(step(asked, turn(1))).toMatchObject({ mode: "list", row: 3 });
    expect(step(asked, { type: "tapRow", row: 1 }).values).toBe(list.values);
    const done = step(asked, press);
    expect(done).toMatchObject({ mode: "list", row: 3, values: { look: 0, mode: 0, brightness: 1 } });
    // With nothing left to reset the values are the same object, so nobody saves them again.
    expect(step(done, press, press).values).toBe(done.values);
  });

  it("scrolls only when it must, and keeps one row of context round the selected one", () => {
    const [view, pitch, pad, count] = [414, 64, 12, 8];
    const seen = (row: number, from: number) => scrollFor(row, count, from, view, pitch, pad);
    expect([0, 1, 2, 3, 4].map((row) => seen(row, 0))).toEqual([0, 0, 0, 0, 0]);
    expect(seen(5, 0)).toBe(7 * pitch - view);
    expect([seen(6, 34), seen(7, 34)]).toEqual([110, 110]);
    // Coming back up it stays put until the row above would be cut off.
    expect([seen(3, 110), seen(2, 110), seen(0, 64)]).toEqual([110, 64, 0]);
    // A page with many more rows works the same way, in both directions.
    for (let row = 0, at = 0; row < 40; row++) {
      at = scrollFor(row, 40, at, view, pitch, pad);
      expect(at).toBeLessThanOrEqual(Math.max(0, row - 1) * pitch);
      expect(at + view).toBeGreaterThanOrEqual(Math.min(40, row + 2) * pitch);
    }
    // Everything fits: it never scrolls.
    expect(scrollFor(2, 3, 0, view, pitch, pad)).toBe(0);
  });
});
