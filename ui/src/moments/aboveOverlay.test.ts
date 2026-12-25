import { describe, expect, it } from "vitest";
import { clearOf, overlaps } from "./aboveOverlay";

const buddy = (x: number, y: number) => ({ x, y, width: 76, height: 76 });
/** What an overlay shows, in the middle of the stage. */
const card = { x: 190, y: 104, width: 420, height: 272 };

describe("the buddy above an overlay", () => {
  it("counts boxes as overlapping only when they share area", () => {
    expect(overlaps(buddy(114, 200), card)).toBe(false);
    expect(overlaps(buddy(115, 200), card)).toBe(true);
  });

  it("stays under when only its bubble would cover something", () => {
    const bubble = { x: 440, y: 260, width: 194, height: 34 };
    expect(clearOf([buddy(640, 200)], [card])).toBe(true);
    expect(clearOf([buddy(640, 200), bubble], [card])).toBe(false);
  });
});
