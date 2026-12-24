import { describe, expect, it } from "vitest";
import { DEFAULTS } from "../settings";
import { applyValues, ROWS, valuesOf } from "./rows";

describe("the Settings rows", () => {
  it("reads the settings into one option per row, and back again unchanged", () => {
    const values = valuesOf(DEFAULTS);
    for (const row of ROWS) expect(row.options[values[row.id]!]).toBeDefined();
    const shown = Object.fromEntries(ROWS.map((row) => [row.id, row.options[values[row.id]!]]));
    expect(shown).toEqual({ look: "Green Room", mode: "Dark", alwaysOn: "After 5 min", brightness: "100%" });
    expect(applyValues(DEFAULTS, values)).toEqual(DEFAULTS);
  });

  it("applies a chosen option", () => {
    const changed = applyValues(DEFAULTS, { ...valuesOf(DEFAULTS), look: 1, mode: 1, brightness: 9, alwaysOn: 0 });
    expect(changed).toMatchObject({ look: "mono", mode: "light", brightness: 100, alwaysOn: "off" });
  });

  it("ignores an option that does not exist", () => {
    expect(applyValues(DEFAULTS, { look: 99, mode: -1 })).toEqual(DEFAULTS);
  });
});
