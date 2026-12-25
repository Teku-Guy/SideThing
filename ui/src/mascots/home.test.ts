// @ts-expect-error The app has no Node types: this test runs in Node, the app never does.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { phaseOver, setupTimer, toggleTimer } from "../state/timer";
import { crossShare, DRIFT_MAX, nextDrift, CROSS_MS, isNight, nextPasser, nextPasserGapMs, propsFor } from "./home";

const NOTHING = { laptop: null, speaker: null, timer: null, heat: null, lamp: false, asleep: null };
const quiet = { ...SAMPLE, pomodoro: setupTimer(SAMPLE.pomodoro) };

describe("propsFor", () => {
  it("shows one prop for what the buddy is doing", () => {
    expect(propsFor("idle", quiet)).toEqual(NOTHING);
    expect(propsFor("typing", quiet)).toEqual({ ...NOTHING, laptop: { engine: "Basalt", rate: "42.6" } });
    expect(propsFor("music", quiet)).toEqual({ ...NOTHING, speaker: { title: "Night Drive", artist: "Lumen Fields" } });
    expect(propsFor("nap", quiet)).toEqual({ ...NOTHING, lamp: true });
  });

  it("shows the hottest GPU, and nothing when no temperature is known", () => {
    expect(propsFor("hot", quiet).heat).toEqual({ tempC: 71 });
    const unknown = { ...quiet, stats: { ...quiet.stats, gpus: quiet.stats.gpus.map((gpu) => ({ ...gpu, tempC: undefined })) } };
    expect(propsFor("hot", unknown)).toEqual(NOTHING);
  });

  it("names the engine that is writing, not one that is only loaded", () => {
    const engines = [{ name: "Idle one", running: true }, { name: "Busy one", running: true, tokensPerSec: 30 }];
    expect(propsFor("typing", { ...quiet, stats: { ...quiet.stats, engines } }).laptop).toEqual({ engine: "Busy one", rate: "30" });
    expect(propsFor("typing", { ...quiet, stats: { ...quiet.stats, engines: [] } })).toEqual(NOTHING);
  });

  it("keeps the timer beside any mood while a phase runs", () => {
    const { timer, speaker } = propsFor("music", SAMPLE);
    expect(speaker).not.toBeNull();
    expect(propsFor("idle", { ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, leftSec: 180 * 60 } }).timer).toMatchObject({ left: "3:00", unit: "h" });
    expect(timer).toMatchObject({ left: "37:42", unit: "", caption: "Work · Round 1", phase: "work" });
    expect(timer?.share).toBeCloseTo(0.246);
    expect(propsFor("idle", { ...SAMPLE, pomodoro: phaseOver(SAMPLE.pomodoro) }).timer).toMatchObject({ caption: "Break · Round 1", phase: "break" });
    expect(propsFor("idle", { ...SAMPLE, pomodoro: toggleTimer(SAMPLE.pomodoro) }).timer).toBeNull();
  });

  it("says the PC is asleep, and shows nothing that needs it", () => {
    expect(propsFor("music", { ...quiet, pcOn: false })).toEqual({ ...NOTHING, asleep: "Desktop is asleep or off" });
    // A PC that cannot be reached is not said to be asleep.
    expect(propsFor("music", { ...quiet, pcOn: false, link: "unreachable" }).asleep).not.toMatch(/asleep/);
    expect(propsFor("idle", { ...SAMPLE, pcOn: false }).timer).not.toBeNull();
  });
});

describe("the window and the passers-by", () => {
  it("is night from 19:00 to 06:00", () => {
    expect([5, 6, 18, 19, 0].map(isNight)).toEqual([true, false, false, true, true]);
  });

  it("sends fireflies only at night and leaves only by day, from either side", () => {
    expect(nextPasser(true, () => 0)).toEqual({ kind: "firefly", from: "left" });
    expect(nextPasser(false, () => 0)).toEqual({ kind: "leaf", from: "left" });
    expect(nextPasser(true, () => 0.99)).toEqual({ kind: "plane", from: "right" });
    expect(nextPasser(false, () => 0.99)).toEqual({ kind: "plane", from: "right" });
  });

  it("waits 20 to 40 seconds", () => {
    expect(nextPasserGapMs(() => 0)).toBe(20_000);
    expect(nextPasserGapMs(() => 1)).toBe(40_000);
  });

  it("crosses for as long as the keyframes do", () => {
    const css: string = readFileSync(new URL("../moments/buddy-home.css", import.meta.url), "utf8");
    expect(css).toContain(`home-cross ${CROSS_MS / 1000}s`);
  });
});

describe("crossShare", () => {
  it("is where a passer-by is level with the buddy, from either side", () => {
    expect(crossShare("left", 400)).toBeCloseTo(0.5);
    expect(crossShare("left", 175)).toBeCloseTo(0.244, 2);
    expect(crossShare("right", 175)).toBeCloseTo(0.756, 2);
    expect(crossShare("left", -500)).toBe(0);
  });
});

describe("nextDrift", () => {
  it("wanders 8 to 12 pixels at a time and never far", () => {
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let at = { x: 0, y: 0 };
    const places = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const next = nextDrift(at, random);
      const gone = Math.hypot(next.x - at.x, next.y - at.y);
      expect(gone).toBeGreaterThan(7);
      expect(gone).toBeLessThan(13);
      expect(Math.max(Math.abs(next.x), Math.abs(next.y))).toBeLessThanOrEqual(DRIFT_MAX);
      places.add(`${next.x},${next.y}`);
      at = next;
    }
    expect(places.size).toBeGreaterThan(200);
  });
});
