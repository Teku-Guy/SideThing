import { expect, test } from "vitest";
import { wheelSteps } from "./input";

test("every click of the device's dial is one step, however many there are", () => {
  // What the Car Thing sent on 2026-12-25: 120 a click to the right, -120 to the left.
  expect(Array.from({ length: 12 }, () => wheelSteps(0, 120))).toEqual(Array(12).fill(1));
  expect(Array.from({ length: 12 }, () => wheelSteps(0, -120))).toEqual(Array(12).fill(-1));
});

test("a wheel that sends 100 a click is one step too, and two clicks at once are two", () => {
  expect(wheelSteps(0, 100)).toBe(1);
  expect(wheelSteps(0, -100)).toBe(-1);
  expect(wheelSteps(0, 240)).toBe(2);
  expect(wheelSteps(60, 120)).toBe(1);
});

test("small moves are added up", () => {
  expect(wheelSteps(0, 30)).toBe(0);
  expect(wheelSteps(80, 30)).toBe(1);
  expect(wheelSteps(-80, -30)).toBe(-1);
  expect(wheelSteps(0, Number.NaN)).toBe(0);
});
