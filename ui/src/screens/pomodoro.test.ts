import { describe, expect, it } from "vitest";
import { elapsedShare, sessionLength, timeLeft } from "./pomodoro-time";

describe("timeLeft", () => {
  it("writes minutes and two-digit seconds", () => {
    expect(timeLeft(0)).toBe("0:00");
    expect(timeLeft(59)).toBe("0:59");
    expect(timeLeft(60)).toBe("1:00");
    expect(timeLeft(2262)).toBe("37:42");
  });
  it("never reads below zero", () => {
    expect(timeLeft(-10)).toBe("0:00");
    expect(timeLeft(Number.NaN)).toBe("0:00");
  });
});

describe("elapsedShare", () => {
  it("is the part of the block already spent", () => {
    expect(elapsedShare(3000, 2262)).toBeCloseTo(0.246, 10);
    expect(elapsedShare(3000, 3000)).toBe(0);
    expect(elapsedShare(3000, 0)).toBe(1);
  });
  it("stays between 0 and 1 and survives odd input", () => {
    expect(elapsedShare(3000, 3100)).toBe(0);
    expect(elapsedShare(0, 10)).toBe(0);
    expect(elapsedShare(Number.NaN, 10)).toBe(0);
  });
});

describe("sessionLength", () => {
  it("adds the blocks up into hours and minutes", () => {
    const blocks = [
      { kind: "work", minutes: 50 },
      { kind: "break", minutes: 10 },
      { kind: "work", minutes: 50 },
    ] as const;
    expect(sessionLength([...blocks])).toBe("1 h 50 min");
  });
  it("leaves out the part that is empty", () => {
    expect(sessionLength([{ kind: "work", minutes: 50 }])).toBe("50 min");
    expect(sessionLength([{ kind: "work", minutes: 60 }, { kind: "break", minutes: 60 }])).toBe("2 h");
    expect(sessionLength([])).toBe("0 min");
  });
});
