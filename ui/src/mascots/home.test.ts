// @ts-expect-error The app has no Node types: this test runs in Node, the app never does.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { CROSS_MS, isNight, nextPasser, nextPasserGapMs, propsFor } from "./home";

const NOTHING = { laptop: null, speaker: null, timer: null, heat: null, lamp: false, asleep: null };
const quiet = { ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, running: false } };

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

  it("keeps the timer beside any mood while a block runs", () => {
    const { timer, speaker } = propsFor("music", SAMPLE);
    expect(speaker).not.toBeNull();
    expect(timer).toMatchObject({ left: "37:42", caption: "Work · 1 of 3" });
    expect(timer?.share).toBeCloseTo(0.246);
    expect(propsFor("idle", { ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, current: 1, leftSec: 60 } }).timer?.caption).toBe("Break · 2 of 3");
    expect(propsFor("idle", { ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, blocks: [] } }).timer).toBeNull();
  });

  it("says the PC is asleep, and shows nothing that needs it", () => {
    expect(propsFor("music", { ...quiet, pcOn: false })).toEqual({ ...NOTHING, asleep: "Desktop" });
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
