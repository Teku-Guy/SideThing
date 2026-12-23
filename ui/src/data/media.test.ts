import { describe, expect, it } from "vitest";
import { playedShare, trackClock } from "./media";

describe("trackClock", () => {
  it("writes minutes and two-digit seconds", () => {
    expect(trackClock(0)).toBe("0:00");
    expect(trackClock(59)).toBe("0:59");
    expect(trackClock(108)).toBe("1:48");
    expect(trackClock(252)).toBe("4:12");
  });
  it("does not tick early or break on odd input", () => {
    expect(trackClock(59.9)).toBe("0:59");
    expect(trackClock(-5)).toBe("0:00");
    expect(trackClock(Number.NaN)).toBe("0:00");
    expect(trackClock(Number.POSITIVE_INFINITY)).toBe("0:00");
  });
});

describe("playedShare", () => {
  it("is position over length", () => {
    expect(playedShare({ positionSec: 63, durationSec: 252 })).toBe(0.25);
  });
  it("stays between 0 and 1", () => {
    expect(playedShare({ positionSec: 300, durationSec: 252 })).toBe(1);
    expect(playedShare({ positionSec: -1, durationSec: 252 })).toBe(0);
  });
  it("is 0 when the length is unknown", () => {
    expect(playedShare({ positionSec: 10, durationSec: 0 })).toBe(0);
    expect(playedShare({ positionSec: Number.NaN, durationSec: 252 })).toBe(0);
    expect(playedShare({ positionSec: 10, durationSec: Number.POSITIVE_INFINITY })).toBe(0);
  });
});
