import { describe, expect, it } from "vitest";
import { placeOf, shiftOf, spotFor, type SpotPlace } from "./spot";

const stage = { width: 800, height: 480 };
// Feet are 218/240 of the way down, so 109 px down a buddy of 120.
const size = 120;
const element = { x: 200, y: 200, width: 300, height: 150 };
const at = (place: SpotPlace, shift = 0.5, rect = element) => spotFor({ stage, element: rect, at: place, shift, size });

describe("spotFor", () => {
  it("stands on top of the element, feet on its top edge", () => {
    expect(at("above")).toEqual({ x: 290, y: 91 });
  });

  it("walks along the element with the shift", () => {
    expect(at("above", 0)).toEqual({ x: 140, y: 91 });
    expect(at("above", 1)).toEqual({ x: 440, y: 91 });
  });

  it("stands beside the element, feet level with its bottom edge", () => {
    expect(at("left")).toEqual({ x: 80, y: 241 });
    expect(at("right")).toEqual({ x: 500, y: 241 });
  });

  it("sits inside each corner", () => {
    expect(at("top-left")).toEqual({ x: 200, y: 200 });
    expect(at("top-right")).toEqual({ x: 380, y: 200 });
    expect(at("bottom-left")).toEqual({ x: 200, y: 230 });
    expect(at("bottom-right")).toEqual({ x: 380, y: 230 });
  });

  it("never leaves the stage", () => {
    const whole = { x: 0, y: 0, width: 800, height: 480 };
    expect(at("above", 0, whole)).toEqual({ x: 0, y: 0 });
    expect(at("above", 1, whole)).toEqual({ x: 680, y: 0 });
    expect(at("right", 0.5, whole)).toEqual({ x: 680, y: 360 });
    expect(at("left", 0.5, whole)).toEqual({ x: 0, y: 360 });
  });

  it("gives whole pixels", () => {
    expect(at("above", 0.333, { x: 10.4, y: 300.6, width: 501, height: 8 })).toEqual({ x: 117, y: 192 });
  });
});

describe("the attributes", () => {
  it("fall back to above, in the middle", () => {
    expect(placeOf(undefined)).toBe("above");
    expect(placeOf("somewhere")).toBe("above");
    expect(placeOf("top-right")).toBe("top-right");
    expect(shiftOf(undefined)).toBe(0.5);
    expect(shiftOf("")).toBe(0.5);
    expect(shiftOf("NaN")).toBe(0.5);
  });

  it("keep the shift between the two ends", () => {
    expect(shiftOf("0")).toBe(0);
    expect(shiftOf("0.25")).toBe(0.25);
    expect(shiftOf("1.7")).toBe(1);
    expect(shiftOf("-1")).toBe(0);
  });
});
