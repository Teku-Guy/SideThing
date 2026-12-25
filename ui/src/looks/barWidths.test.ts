import { expect, it } from "vitest";
import { barWidths } from "./barWidths";

it("shares the room by the minutes, and takes what a short bar needs off the others", () => {
  expect(barWidths([50, 50], 200, 60)).toEqual([100, 100]);
  expect(barWidths([50, 10, 50], 700, 100)).toEqual([300, 100, 300]);
});

it("gives a bar of unknown length the least, and all of them the same when none is known", () => {
  expect(barWidths([50, 0], 300, 100)).toEqual([200, 100]);
  expect(barWidths([0, 0, 0], 300, 50)).toEqual([100, 100, 100]);
  expect(barWidths([], 300, 50)).toEqual([]);
});
