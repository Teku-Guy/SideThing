import { describe, expect, it } from "vitest";
import { shareAlong } from "./scrub";

describe("shareAlong", () => {
  const bar = { left: 100, width: 400 };
  it("is the share of the bar left of the finger", () => {
    expect(shareAlong(100, bar)).toBe(0);
    expect(shareAlong(400, bar)).toBe(0.75);
  });
  it("stays on the bar when the finger goes past an end", () => {
    expect(shareAlong(20, bar)).toBe(0);
    expect(shareAlong(900, bar)).toBe(1);
  });
  it("has no answer for a bar that is not drawn", () => {
    expect(shareAlong(200, { left: 0, width: 0 })).toBeNull();
    expect(shareAlong(Number.NaN, bar)).toBeNull();
  });
});
