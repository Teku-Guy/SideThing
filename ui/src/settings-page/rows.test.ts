import { describe, expect, it } from "vitest";
import { DEFAULTS } from "../settings";
import { stepPage, startPage } from "./model";
import { applyValues, atDefaults, buddiesOn, mascotOf, modeOf, ROWS, valuesOf } from "./rows";

describe("the Settings rows", () => {
  it("reads the settings into one option per row, and back again unchanged", () => {
    const values = valuesOf(DEFAULTS);
    const choices = ROWS.filter((row) => row.opens !== "confirm");
    for (const row of choices) expect(row.options[values[row.id]!]).toBeDefined();
    const shown = Object.fromEntries(choices.map((row) => [row.id, row.options[values[row.id]!]]));
    expect(shown).toEqual({
      look: "Green Room",
      mode: "Dark",
      buddyShows: "Off",
      buddy: "Match the look",
      buddyVersion: "First",
      alwaysOn: "After 5 min",
      brightness: "100%",
    });
    expect(applyValues(DEFAULTS, values)).toEqual(DEFAULTS);
  });

  it("applies a chosen option", () => {
    const changed = applyValues(DEFAULTS, { ...valuesOf(DEFAULTS), look: 1, mode: 1, brightness: 9, alwaysOn: 0 });
    expect(changed).toMatchObject({ look: "mono", mode: "light", brightness: 100, alwaysOn: "off" });
  });

  it("names a buddy's versions after what they are, for the character that is chosen", () => {
    const version = ROWS.find((row) => row.id === "buddyVersion")!;
    const own = valuesOf(DEFAULTS);
    expect([0, 1, 2].map((option) => version.says!(option, own))).toEqual(["Wav file", "Speaker", "Note"]);
    const cairn = { ...own, buddy: ROWS.find((row) => row.id === "buddy")!.options.indexOf("Cairn") };
    expect([0, 1, 2].map((option) => version.says!(option, cairn))).toEqual(["Columns", "Stones", "Volcano"]);
    expect(mascotOf({ ...cairn, buddyVersion: 2 })).toBe("cairnC");
    expect(applyValues(DEFAULTS, { ...cairn, buddyVersion: 2, buddyShows: 1 })).toMatchObject({ buddy: "cairn", buddyVersion: 2, buddyShows: "on" });
  });

  it("tells whether the buddies are on, and the mode", () => {
    const own = valuesOf(DEFAULTS);
    expect([buddiesOn(own), buddiesOn({ ...own, buddyShows: 1 }), buddiesOn({})]).toEqual([false, true, false]);
    expect([modeOf(own), modeOf({ ...own, mode: 1 }), modeOf({})]).toEqual(["dark", "light", "dark"]);
  });

  it("ignores an option that does not exist", () => {
    expect(applyValues(DEFAULTS, { look: 99, mode: -1 })).toEqual(DEFAULTS);
  });

  it("resets every row to its default on the second press of the last row, and leaves the rest alone", () => {
    const mine = { ...DEFAULTS, look: "aurora", mode: "light", buddy: "cairn", buddyVersion: 2, buddyShows: "on", alwaysOn: "off", brightness: 30, effects: "lite", screen: "stats" } as const;
    const last = ROWS.length - 1;
    expect(ROWS[last]).toMatchObject({ id: "reset", opens: "confirm" });
    const list = { ...startPage(ROWS, valuesOf(mine)), row: last };
    const asked = stepPage(ROWS, list, { type: "press" }).state;
    expect(applyValues(mine, asked.values)).toEqual(mine);
    expect(applyValues(mine, stepPage(ROWS, asked, { type: "back" }).state.values)).toEqual(mine);
    const done = stepPage(ROWS, asked, { type: "press" }).state;
    expect(done).toMatchObject({ row: last, mode: "list" });
    expect(applyValues(mine, done.values)).toEqual({ ...DEFAULTS, effects: "lite", screen: "stats" });
    expect([atDefaults(asked.values), atDefaults(done.values)]).toEqual([false, true]);
    expect([ROWS[last]!.says!(0, asked.values), ROWS[last]!.says!(0, done.values)]).toEqual(["", "All default"]);
  });
});
