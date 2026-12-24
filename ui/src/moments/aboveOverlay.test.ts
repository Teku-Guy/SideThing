import { describe, expect, it } from "vitest";
import { clearOf, onVolumeArc, overlaps } from "./aboveOverlay";

const buddy = (x: number, y: number) => ({ x, y, width: 76, height: 76 });
/** The hold card: 420 by 272 in the middle of the stage. */
const card = { x: 190, y: 104, width: 420, height: 272 };

describe("the buddy above an overlay", () => {
  it("counts boxes as overlapping only when they share area", () => {
    expect(overlaps(buddy(114, 200), card)).toBe(false);
    expect(overlaps(buddy(115, 200), card)).toBe(true);
  });

  it("knows the arc from the space inside its curve", () => {
    expect(onVolumeArc(buddy(640, 200))).toBe(true);
    // The two ends of the arc, with their round caps.
    expect(onVolumeArc(buddy(700, 385))).toBe(true);
    expect(onVolumeArc(buddy(714, 396))).toBe(false);
    // Between the arc and the right edge of the stage there is room.
    expect(onVolumeArc(buddy(722, 202))).toBe(false);
    expect(onVolumeArc(buddy(28, 263))).toBe(false);
  });

  it("minds the arc only for the volume", () => {
    expect(clearOf([buddy(640, 200)], [card], true)).toBe(false);
    expect(clearOf([buddy(640, 200)], [card], false)).toBe(true);
  });

  it("stays under when only its bubble would cover something", () => {
    const bubble = { x: 440, y: 260, width: 194, height: 34 };
    expect(clearOf([buddy(640, 200)], [card], false)).toBe(true);
    expect(clearOf([buddy(640, 200), bubble], [card], false)).toBe(false);
  });
});
