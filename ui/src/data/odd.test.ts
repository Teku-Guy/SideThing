import { describe, expect, it } from "vitest";
import { known, listOf, placesOf, textOf } from "./odd";

describe("known", () => {
  it("passes a real reading through, no higher than its limit", () => {
    expect(known(0)).toBe(0);
    expect(known(21.4)).toBe(21.4);
    expect(known(1e9, 100)).toBe(100);
  });
  it("is undefined for anything that cannot be a reading", () => {
    for (const odd of [undefined, null as never, "7" as never, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(known(odd, 100)).toBeUndefined();
    }
  });
  it("ignores a limit that is not known", () => {
    for (const odd of [Number.NaN, 0, -1, undefined]) expect(known(21, odd)).toBe(21);
  });
});

describe("listOf, textOf and placesOf", () => {
  it("pass good input through", () => {
    expect(listOf([1, 2])).toEqual([1, 2]);
    expect(textOf("  Spotify ")).toBe("Spotify");
    expect(placesOf(2.9)).toBe(2);
    expect(placesOf(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
  });
  it("give an empty value for odd input", () => {
    expect(listOf(undefined)).toEqual([]);
    expect(listOf(null as never)).toEqual([]);
    expect(textOf(undefined)).toBe("");
    expect(textOf(5 as never)).toBe("");
    expect(placesOf(Number.NaN)).toBe(0);
    expect(placesOf(-3)).toBe(0);
  });
});
