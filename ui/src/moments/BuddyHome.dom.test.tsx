// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SAMPLE } from "../data/sample";
import { phaseOver } from "../state/timer";
import { BuddyHome } from "./BuddyHome";

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const buddy = () => document.querySelector<HTMLElement>("[data-buddy]")!.dataset;
const mascot = () => document.querySelector<HTMLElement>("[data-mascot]")!.dataset;
const home = (props: Partial<Parameters<typeof BuddyHome>[0]> = {}) => <BuddyHome kind="mochi" mood="idle" data={SAMPLE} still={false} {...props} />;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("sits down when it is left alone, and gets up for a tap", () => {
  render(home());
  wait(24_000);
  expect(buddy().sit).toBeUndefined();
  wait(1000);
  expect(buddy().sit).toBe("true");
  fireEvent.click(document.querySelector("button")!, { detail: 0 });
  expect(buddy().sit).toBeUndefined();
  // The hop it came in with was the first of the three answers.
  expect(mascot().hop).toBe("giggle");
});

it("does not sit while it has something to do", () => {
  render(home({ mood: "music" }));
  wait(60_000);
  expect(buddy().sit).toBeUndefined();
});

it("holds still on the dimmed display, with nothing going by", () => {
  render(home({ dim: true, lean: "left" }));
  for (let waited = 0; waited < 120_000; waited += 1000) {
    wait(1000);
    expect([mascot().antic, mascot().hop, buddy().sit, buddy().lean]).toEqual([undefined, undefined, undefined, undefined]);
    expect(document.querySelector("[data-passer]")).toBeNull();
  }
  expect(mascot().still).toBe("true");
});

it("has nothing on the dimmed display that a look's own CSS could paint on", () => {
  render(home({ dim: true }));
  // Aurora draws its lights on [data-drift]: with that on the wrapper the black display glowed.
  expect(document.querySelector("[data-home] [data-drift], [data-home][data-drift]")).toBeNull();
  expect(document.querySelector("[data-home] > [data-burn-in]")).not.toBeNull();
});

it("does not wander about while it sits", () => {
  render(home());
  wait(25_000);
  wait(3000);
  expect(buddy().sit).toBe("true");
  for (let waited = 0; waited < 90_000; waited += 500) {
    wait(500);
    expect(mascot().antic).toBeUndefined();
  }
});

it("says on the dimmed display that a phase has begun, without the cheer", () => {
  render(home({ dim: true, mood: "cheer", says: "Nice work!", data: { ...SAMPLE, pomodoro: phaseOver(SAMPLE.pomodoro) } }));
  expect(mascot().state).toBe("idle");
  expect(document.body.textContent).toContain("Break time · 10 min");
});
