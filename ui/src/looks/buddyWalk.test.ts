import { describe, expect, it } from "vitest";
import { dialCorner, fillEnd } from "./buddyWalk";

describe("fillEnd", () => {
  const row = { lengths: [50, 10, 50], width: 122, gap: 6 };
  it("follows the fill through the running bar", () => {
    expect(fillEnd({ ...row, current: 0, spent: 0 })).toBe(0);
    expect(fillEnd({ ...row, current: 0, spent: 0.5 })).toBe(25);
    expect(fillEnd({ ...row, current: 2, spent: 1 })).toBe(122);
  });
  it("skips the gaps before the running bar", () => {
    expect(fillEnd({ ...row, current: 1, spent: 0 })).toBe(56);
  });
  it("copes with no lengths, and with a running block past the bars drawn", () => {
    expect(fillEnd({ lengths: [], current: 0, spent: 0.5, width: 100, gap: 6 })).toBe(50);
    expect(fillEnd({ ...row, current: 9, spent: 0 })).toBe(122);
  });
});

describe("dialCorner", () => {
  it("goes round clockwise from the top", () => {
    expect([0, 0.3, 0.6, 1].map(dialCorner)).toEqual(["top-right", "bottom-right", "bottom-left", "top-left"]);
  });
});
