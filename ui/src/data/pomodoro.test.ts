import { describe, expect, it } from "vitest";
import {
  bigTime,
  blockCaption,
  blockDone,
  blockFill,
  blockLength,
  blockMinutes,
  blockName,
  blockWindow,
  clampMinutes,
  currentIndex,
  elapsedShare,
  hasTimer,
  isReady,
  noTimerWords,
  primaryLabel,
  sessionLength,
  sessionOver,
  spentShare,
  statusLine,
  timeLeft,
} from "./pomodoro";
import { SAMPLE } from "./sample";
import type { Pomodoro } from "./types";

describe("setting a block's length", () => {
  it("clampMinutes gives the nearest multiple of 5 from 5 to 180", () => {
    const pairs = [[25, 25], [27, 25], [28, 30], [0, 5], [-40, 5], [181, 180], [Infinity, 180], [-Infinity, 5], [NaN, 25]] as const;
    for (const [asked, given] of pairs) expect(clampMinutes(asked)).toBe(given);
  });

  it("isReady only while a block stands still with all its time left", () => {
    const ready: Pomodoro = { ...SAMPLE.pomodoro, running: false, leftSec: 50 * 60 };
    expect(isReady(ready)).toBe(true);
    expect(isReady({ ...ready, leftSec: 50 * 60 - 1 })).toBe(true);
    expect(isReady({ ...ready, leftSec: 50 * 60 - 2 })).toBe(false);
    expect(isReady({ ...ready, leftSec: NaN })).toBe(false);
    expect(isReady({ ...ready, running: true })).toBe(false);
    expect(isReady({ ...ready, current: 1, leftSec: 600, finished: 0 })).toBe(false);
    expect(isReady({ ...ready, blocks: [] })).toBe(false);
    expect(isReady({ ...ready, blocks: [{ kind: "work", minutes: 0 }], leftSec: 0 })).toBe(false);
  });
});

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
  it("is not known when one of the lengths is not", () => {
    for (const minutes of [0, NaN, -5]) expect(sessionLength([{ kind: "work", minutes: 50 }, { kind: "break", minutes }])).toBe("\u2013");
  });
});

describe("blockDone", () => {
  const blocks = [
    { kind: "work" as const, minutes: 50 },
    { kind: "break" as const, minutes: 10 },
    { kind: "work" as const, minutes: 50 },
  ];
  const base = { leftSec: 600, current: 1, blocks, running: false, endsAt: "" };

  it("is nothing unless a block has just ended", () => {
    expect(blockDone(base)).toBeNull();
    expect(blockDone({ ...base, finished: 9 })).toBeNull();
  });

  it("says which block ended and what comes next", () => {
    expect(blockDone({ ...base, finished: 0 })).toEqual({
      caption: "Work block 1 of 3 done",
      headline: "Break time",
      length: "10 minutes",
      start: "Start break",
      dismiss: "End session",
      over: false,
    });
    expect(blockDone({ ...base, current: 2, finished: 1 })).toEqual({
      caption: "Break 2 of 3 done",
      headline: "Back to work",
      length: "50 minutes",
      start: "Start work",
      dismiss: "End session",
      over: false,
    });
  });

  it("writes one minute without the s, and survives a length that is not a number", () => {
    const odd = [{ kind: "work" as const, minutes: 1 }, { kind: "break" as const, minutes: Number.NaN }, { kind: "work" as const, minutes: 50 }];
    expect(blockDone({ ...base, blocks: odd, current: 0, finished: 1 })?.length).toBe("1 minute");
    expect(blockDone({ ...base, blocks: odd, current: 1, finished: 0 })?.length).toBe("");
    expect(blockDone({ ...base, blocks: odd, current: 0, finished: 2 })).toMatchObject({ headline: "Session done", length: "" });
  });

  it("says the session is over after the last block, wherever current went", () => {
    const over = {
      caption: "Work block 3 of 3 done",
      headline: "Session done",
      length: "1 h 50 min",
      start: "Start again",
      dismiss: "Close",
      over: true,
    };
    expect(blockDone({ ...base, current: 0, finished: 2 })).toEqual(over);
    expect(blockDone({ ...base, current: 3, finished: 2 })).toEqual(over);
  });

  it("survives no blocks", () => {
    expect(blockDone({ ...base, blocks: [], finished: 0 })).toBeNull();
    expect(blockDone({ ...base, blocks: undefined as never, finished: 0 })).toBeNull();
  });
});

const ODD = [Number.NaN, Number.POSITIVE_INFINITY, -5, undefined as never];
/** The sample: block 1 of 3, 50 minutes, 37:42 left, running, ends 3:10 PM. */
const pomodoro = (over: Partial<Pomodoro> = {}): Pomodoro => ({ ...SAMPLE.pomodoro, ...over });
const untouched = { leftSec: 3000 };
const none = [pomodoro({ blocks: [] }), pomodoro({ blocks: undefined as never })];
const eight = Array.from({ length: 8 }, (_, index) => ({ kind: index % 2 ? ("break" as const) : ("work" as const), minutes: index + 1 }));

describe("blockName, blockMinutes and blockLength", () => {
  it("name a block and its length", () => {
    expect(blockName({ kind: "work" })).toBe("Work");
    expect(blockName({ kind: "break" })).toBe("Break");
    expect(blockName({ kind: "nap" as never })).toBe("Work");
    expect(blockMinutes({ minutes: 24.6 })).toBe(25);
    expect(blockLength({ minutes: 90 })).toBe("1 h 30 min");
  });
  it("read an odd length as not known", () => {
    for (const minutes of ODD) {
      expect(blockMinutes({ minutes })).toBe(0);
      expect(blockLength({ minutes })).toBe("\u2013");
    }
  });
});

describe("hasTimer", () => {
  it("is false with no blocks", () => {
    expect(hasTimer(pomodoro())).toBe(true);
    for (const empty of none) expect(hasTimer(empty)).toBe(false);
    expect(noTimerWords.title).toBe("No timer set");
  });
});

describe("currentIndex and spentShare", () => {
  it("point at the current block and measure it", () => {
    expect(currentIndex(pomodoro({ current: 1 }))).toBe(1);
    expect(spentShare(pomodoro())).toBeCloseTo(0.246, 10);
    expect(spentShare(pomodoro(untouched))).toBe(0);
  });
  it("stay inside the list", () => {
    expect(currentIndex(pomodoro({ current: 3 }))).toBe(2);
    expect(currentIndex(pomodoro({ current: 0.5 }))).toBe(0);
    for (const current of ODD) expect(currentIndex(pomodoro({ current }))).toBe(0);
    for (const empty of none) {
      expect(currentIndex(empty)).toBe(-1);
      expect(spentShare(empty)).toBe(0);
    }
  });
});

describe("blockCaption", () => {
  it("says which block it is", () => {
    expect(blockCaption(pomodoro())).toBe("Work · 1 of 3");
    expect(blockCaption(pomodoro({ current: 1 }))).toBe("Break · 2 of 3");
    expect(blockCaption(pomodoro({ current: 9 }))).toBe("Work · 3 of 3");
    for (const empty of none) expect(blockCaption(empty)).toBe("No timer set");
  });
});

describe("statusLine and primaryLabel", () => {
  const says = (over: Partial<Pomodoro>) => [statusLine(pomodoro(over)), primaryLabel(pomodoro(over))];

  it("say when it ends only while it runs", () => {
    expect(says({})).toEqual(["Ends 3:10 PM", "Pause"]);
    expect(says({ running: false })).toEqual(["Paused", "Resume"]);
    expect(says({ running: false, ...untouched })).toEqual(["Ready", "Start"]);
  });
  it("are never empty", () => {
    for (const endsAt of ["", "  ", undefined as never]) expect(says({ endsAt })).toEqual(["Running", "Pause"]);
    for (const empty of none) expect([statusLine(empty), primaryLabel(empty)]).toEqual(["No timer set", "Start"]);
  });
  it("read an odd time as a block that has not begun", () => {
    expect(says({ running: false, leftSec: Number.NaN })).toEqual(["Ready", "Start"]);
    expect(says({ running: false, leftSec: 9999 })).toEqual(["Ready", "Start"]);
  });
  it("take a block of unknown length with time left to be part way", () => {
    const blocks = [{ kind: "work" as const, minutes: 0 }];
    expect(says({ blocks, running: false, leftSec: 25 * 60 })).toEqual(["Paused", "Resume"]);
    expect(says({ blocks, running: false, leftSec: 0 })).toEqual(["Ready", "Start"]);
    expect(says({ blocks })).toEqual(["Ends 3:10 PM", "Pause"]);
  });
});

describe("blockWindow", () => {
  const at = (current: number, rows: number, blocks = eight) => {
    const { first, before, after, blocks: shown } = blockWindow(pomodoro({ blocks, current }), rows);
    return [first, shown.length, before, after];
  };

  it("lists them all while they fit", () => {
    expect(blockWindow(pomodoro(), 4)).toEqual({ blocks: SAMPLE.pomodoro.blocks, first: 0, before: 0, after: 0 });
    expect(at(7, Number.POSITIVE_INFINITY)).toEqual([0, 8, 0, 0]);
  });
  it("moves on with the session, one block behind the current one", () => {
    expect(at(0, 4)).toEqual([0, 4, 0, 4]);
    expect(at(1, 4)).toEqual([0, 4, 0, 4]);
    expect(at(3, 4)).toEqual([2, 4, 2, 2]);
    expect(at(5, 4)).toEqual([4, 4, 4, 0]);
    expect(at(7, 4)).toEqual([4, 4, 4, 0]);
    expect(blockWindow(pomodoro({ blocks: eight, current: 3 }), 2).blocks).toEqual([eight[2], eight[3]]);
  });
  it("always has the current block in it", () => {
    for (let rows = 1; rows <= 9; rows++) {
      for (let current = 0; current < eight.length; current++) {
        const { blocks, first, before, after } = blockWindow(pomodoro({ blocks: eight, current }), rows);
        expect(blocks[current - first]).toBe(eight[current]);
        expect(before + blocks.length + after).toBe(eight.length);
      }
    }
  });
  it("survives odd room and no blocks", () => {
    for (const rows of [0, -2, Number.NaN]) expect(at(5, rows)).toEqual([5, 1, 5, 2]);
    for (const empty of none) expect(blockWindow(empty, 4)).toEqual({ blocks: [], first: 0, before: 0, after: 0 });
  });
});

describe("blockFill", () => {
  const fills = (over: Partial<Pomodoro>) => [0, 1, 2].map((index) => blockFill(pomodoro(over), index));

  it("fills what is finished and part of the current one", () => {
    expect(fills({ current: 1, leftSec: 150 })).toEqual([1, 0.75, 0]);
    expect(fills({ ...untouched })).toEqual([0, 0, 0]);
  });
  it("fills everything once the session is over", () => {
    expect(fills({ current: 0, finished: 2, ...untouched })).toEqual([1, 1, 1]);
  });
  it("is 0 where there is no block", () => {
    for (const index of [-1, 3, 0.5, Number.NaN]) expect(blockFill(pomodoro({ current: 2 }), index)).toBe(0);
    for (const empty of none) expect(blockFill(empty, 0)).toBe(0);
  });
});

describe("bigTime", () => {
  it("is minutes and seconds under 100 minutes", () => {
    expect(bigTime(2262)).toEqual({ text: "37:42", unit: "", spoken: "37 minutes 42 seconds left" });
    expect(bigTime(61.9)).toEqual({ text: "1:01", unit: "", spoken: "1 minute 1 second left" });
    expect(bigTime(5999).text).toBe("99:59");
  });
  it("is hours and minutes from there up", () => {
    expect(bigTime(6000)).toEqual({ text: "1:40", unit: "h", spoken: "1 hour 40 minutes left" });
    expect(bigTime(180 * 60)).toEqual({ text: "3:00", unit: "h", spoken: "3 hours 0 minutes left" });
    expect(bigTime(180 * 60 - 1).text).toBe("2:59");
  });
  it("is never wider than five characters", () => {
    for (const sec of [0, 599, 5999, 6000, 35999, 36000, 359999, 360000, 1e12]) expect(bigTime(sec).text.length).toBeLessThanOrEqual(5);
    expect(bigTime(1e12)).toMatchObject({ text: "99:59", unit: "h" });
  });
  it("reads odd input as no time left", () => {
    for (const odd of ODD) expect(bigTime(odd)).toMatchObject({ text: "0:00", unit: "" });
  });
});

describe("sessionOver", () => {
  it("is true only when the last block has just ended", () => {
    expect(sessionOver(pomodoro({ finished: 2 }))).toBe(true);
    expect(sessionOver(pomodoro({ finished: 1 }))).toBe(false);
    expect(sessionOver(pomodoro())).toBe(false);
    expect(sessionOver(pomodoro({ blocks: [], finished: -1 }))).toBe(false);
  });
});
