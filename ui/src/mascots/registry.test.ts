import { describe, expect, it } from "vitest";
import { LOOKS } from "../looks/ids";
import { drawMascot, MASCOT_STATES } from "./engine";
import { FAMILIES, isMascot, MASCOTS, NATIVE, type MascotId } from "./registry";

describe("the mascots", () => {
  const ids = Object.keys(MASCOTS) as MascotId[];

  it("are thirteen characters in three versions each, every one in exactly one family", () => {
    expect(ids).toHaveLength(39);
    expect(FAMILIES).toHaveLength(13);
    expect([...FAMILIES.flat()].sort()).toEqual([...ids].sort());
  });

  it("keep one name across a character's versions, and a different version name for each", () => {
    for (const family of FAMILIES) {
      expect(new Set(family.map((id) => MASCOTS[id].name)).size).toBe(1);
      expect(new Set(family.map((id) => MASCOTS[id].vname)).size).toBe(3);
    }
  });

  it("give every look a mascot of its own", () => {
    for (const look of LOOKS) expect(isMascot(NATIVE[look.id])).toBe(true);
    expect(new Set(Object.values(NATIVE)).size).toBe(LOOKS.length);
  });

  it("draw every mascot in every state as one whole picture that says who it is", () => {
    for (const id of ids) {
      for (const state of MASCOT_STATES) {
        const svg = drawMascot(MASCOTS[id], id, state, 120, "t");
        expect(svg).toContain(`aria-label="${MASCOTS[id].name}, ${state}"`);
        expect(svg).toContain(`cn-k-${id}`);
        expect(svg).toContain("</svg>");
        // A value that was never worked out would be written into the drawing as a word.
        expect(svg).not.toMatch(/undefined|NaN|\[object/);
      }
    }
  });

  it("knows a mascot id from anything else", () => {
    expect(isMascot("wave")).toBe(true);
    expect(isMascot("toString")).toBe(false);
    expect(isMascot(3)).toBe(false);
  });
});
