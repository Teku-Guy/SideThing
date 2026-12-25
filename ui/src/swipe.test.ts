import { describe, expect, it } from "vitest";
import { maySwipeFrom, NO_SWIPE, SWIPE_MAX_MS, SWIPE_MIN_PX, SWIPE_SIDEWAYS, swipeOf, swipeTo, takesMove } from "./swipe";

describe("swipeOf", () => {
  it("knows a quick sideways stroke, and which way it went", () => {
    expect(swipeOf({ dx: -120, dy: 10, ms: 200 })).toBe("left");
    expect(swipeOf({ dx: 120, dy: -20, ms: 200 })).toBe("right");
  });

  it("is not a swipe when it is short, slow, or mostly up and down", () => {
    expect(swipeOf({ dx: -(SWIPE_MIN_PX - 1), dy: 0, ms: 200 })).toBeNull();
    expect(swipeOf({ dx: -200, dy: 0, ms: SWIPE_MAX_MS + 1 })).toBeNull();
    expect(swipeOf({ dx: -100, dy: 80, ms: 200 })).toBeNull();
    expect(swipeOf({ dx: 4, dy: 3, ms: 90 })).toBeNull();
    expect(swipeOf({ dx: Number.NaN, dy: 0, ms: 100 })).toBeNull();
  });

  it("takes a slanting stroke only while it goes sideways enough", () => {
    const dx = 100;
    const steepest = dx / SWIPE_SIDEWAYS;
    expect(swipeOf({ dx: -dx, dy: steepest, ms: 200 })).toBe("left");
    expect(swipeOf({ dx: -dx, dy: -steepest - 1, ms: 200 })).toBeNull();
    // A true diagonal, however long.
    expect(swipeOf({ dx: 300, dy: 300, ms: 200 })).toBeNull();
  });

  it("takes a stroke that is exactly at the limits", () => {
    expect(swipeOf({ dx: SWIPE_MIN_PX, dy: 0, ms: SWIPE_MAX_MS })).toBe("right");
  });

  it("measures in the screen's own units when the screen is drawn scaled", () => {
    // 100 px on a screen drawn at double size is only 50 of its own pixels.
    expect(swipeOf({ dx: -100, dy: 0, ms: 200 }, 2)).toBeNull();
    expect(swipeOf({ dx: -100, dy: 0, ms: 200 }, 0.5)).toBe("left");
  });
});

describe("maySwipeFrom", () => {
  it("is false inside an element that keeps sideways strokes for itself", () => {
    expect(maySwipeFrom({ closest: (selector) => (selector === NO_SWIPE ? {} : null) })).toBe(false);
  });
  it("is true anywhere else, and for a target that is no element", () => {
    expect(maySwipeFrom({ closest: () => null })).toBe(true);
    expect(maySwipeFrom({})).toBe(true);
    expect(maySwipeFrom(null)).toBe(true);
  });
});

describe("takesMove", () => {
  const anywhere = { closest: () => null };
  const settings = { closest: (selector: string) => (selector === "[data-settings]" ? {} : null) };

  it("is true for a finger that goes sideways", () => {
    expect(takesMove({ dx: -20, dy: 4 }, anywhere)).toBe(true);
    expect(takesMove({ dx: 20, dy: -4 }, null)).toBe(true);
  });
  it("leaves up and down, and Settings, to the browser", () => {
    expect(takesMove({ dx: 4, dy: -20 }, anywhere)).toBe(false);
    expect(takesMove({ dx: 0, dy: 0 }, anywhere)).toBe(false);
    expect(takesMove({ dx: -20, dy: 4 }, settings)).toBe(false);
  });
});

describe("swipeTo", () => {
  const screens = ["now", "pomodoro", "stats", "deck"] as const;

  it("goes on with a swipe left and back with a swipe right, round and round", () => {
    expect(swipeTo(screens, "now", "left")).toBe("pomodoro");
    expect(swipeTo(screens, "stats", "right")).toBe("pomodoro");
    expect(swipeTo(screens, "deck", "left")).toBe("now");
    expect(swipeTo(screens, "now", "right")).toBe("deck");
  });
});
