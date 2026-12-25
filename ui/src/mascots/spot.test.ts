import { describe, expect, it } from "vitest";
import { bubbleSpot, overlaySpots, placeOf, roomToWalk, shiftOf, spotFor, type SpotPlace } from "./spot";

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
    expect(at("above", 0.25)).toEqual({ x: 215, y: 91 });
    expect(at("above", 0.75)).toEqual({ x: 365, y: 91 });
  });

  it("keeps its body over the element at both ends, where that is wide enough", () => {
    // A tenth of the square at each side is empty.
    expect(at("above", 0).x).toBe(188);
    expect(at("above", 1).x).toBe(392);
    expect(at("above", 1, { ...element, width: 40 }).x).toBe(180);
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

describe("roomToWalk", () => {
  // A buddy of 100 at 400, 200: its body is 410 to 490 across, and 210 to just over 290 down.
  const walk = (way: "left" | "right", things: { x: number; y: number; width: number; height: number }[], ledge?: typeof element) => roomToWalk({ from: { x: 400, y: 200 }, size: 100, way, want: 34, things, ledge });

  it("is all it wants when nothing is near", () => {
    expect(walk("left", [])).toBe(34);
    expect(walk("left", [{ x: 0, y: 220, width: 300, height: 20 }])).toBe(34);
  });

  it("stops short of a word on its way", () => {
    expect(walk("left", [{ x: 300, y: 220, width: 90, height: 20 }])).toBe(16);
    expect(walk("right", [{ x: 510, y: 220, width: 90, height: 20 }])).toBe(16);
    expect(walk("right", [{ x: 491, y: 220, width: 90, height: 20 }])).toBe(0);
  });

  it("is not held back by what is above, below, behind or under it", () => {
    expect(walk("left", [{ x: 300, y: 150, width: 90, height: 60 }, { x: 300, y: 295, width: 90, height: 20 }])).toBe(34);
    expect(walk("left", [{ x: 510, y: 220, width: 90, height: 20 }, { x: 380, y: 280, width: 300, height: 100 }])).toBe(34);
  });

  it("does not walk off what it stands on", () => {
    expect(walk("left", [], { x: 430, y: 290, width: 300, height: 50 })).toBe(20);
    expect(walk("right", [], { x: 100, y: 290, width: 345, height: 50 })).toBe(0);
  });
});

describe("overlaySpots", () => {
  it("stands on the card of a hold, and to the left of the volume's number", () => {
    const card = { x: 190, y: 104, width: 420, height: 272 };
    const hold = overlaySpots("hold", card, stage, 76)[0]!;
    expect(hold.y + 76 * (218 / 240)).toBeCloseTo(104, 0);
    expect(hold.x).toBeGreaterThan(card.x);
    expect(hold.x + 76).toBeLessThanOrEqual(card.x + card.width);
    const short = overlaySpots("volume", { x: 500, y: 160, width: 124, height: 160 }, stage, 76)[0]!;
    // The same place when the number gets a digit more.
    expect(overlaySpots("volume", { x: 440, y: 160, width: 184, height: 160 }, stage, 76)[0]!).toEqual(short);
    expect(overlaySpots("volume", { x: 184, y: 160, width: 440, height: 160 }, stage, 76)[0]!.x + 76).toBeLessThan(184);
  });
});

describe("bubbleSpot", () => {
  const sizes = { one: { width: 200, height: 34 }, two: { width: 120, height: 48 } };
  const ask = (given: Partial<Parameters<typeof bubbleSpot>[0]> = {}) => bubbleSpot({ buddy: { x: 400, y: 200 }, size: 76, stage, sizes, whole: true, controls: [], words: [], ...given });
  const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

  it("goes beside the buddy, towards the middle, as it always did", () => {
    expect(ask()).toEqual({ x: 194, y: 214, lines: 1 });
    expect(ask({ buddy: { x: 20, y: 200 } })).toEqual({ x: 102, y: 214, lines: 1 });
  });

  it("flips to the other side, and then goes over its head", () => {
    const left = box(190, 200, 60, 48);
    expect(ask({ controls: [left] })).toEqual({ x: 482, y: 214, lines: 1 });
    expect(ask({ controls: [left, box(600, 200, 60, 48)] })).toEqual({ x: 338, y: 170, lines: 1 });
  });

  it("takes two lines where one does not fit, or would be cut short", () => {
    const row = [box(190, 160, 80, 90), box(620, 160, 80, 90), box(330, 160, 20, 30)];
    expect(ask({ controls: row })?.lines).toBe(2);
    expect(ask({ whole: false })?.lines).toBe(2);
  });

  it("covers words only when it must, and a control never", () => {
    const words = box(190, 214, 60, 20);
    expect(ask({ words: [words] })?.x).toBe(482);
    const everywhere = box(0, 0, 800, 480);
    expect(ask({ words: [everywhere] })).toEqual(ask());
    expect(ask({ controls: [everywhere] })).toBeNull();
  });

  it("never leaves the stage", () => {
    for (const x of [0, 200, 400, 724]) {
      for (const y of [0, 52, 300, 404]) {
        const at = ask({ buddy: { x, y } });
        if (!at) continue;
        const { width, height } = at.lines === 1 ? sizes.one : sizes.two;
        expect(at.x >= 0 && at.y >= 0 && at.x + width <= 800 && at.y + height <= 480).toBe(true);
      }
    }
  });
});
