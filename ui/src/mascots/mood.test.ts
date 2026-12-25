import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { phaseOver, setupTimer, stopTimer } from "../state/timer";
import { AWAKE_MS, moodOf, restlessness, STIR_EVERY_MS, STIR_MS } from "./mood";

describe("moodOf", () => {
  const quiet = {
    media: { ...SAMPLE.media, playing: false },
    pomodoro: setupTimer(SAMPLE.pomodoro),
    stats: { ...SAMPLE.stats, engines: [], gpus: SAMPLE.stats.gpus.map((gpu) => ({ ...gpu, tempC: 40 })) },
  };

  it("naps when nothing is going on, and watches while only the timer runs", () => {
    expect(moodOf(quiet)).toBe("nap");
    expect(moodOf({ ...quiet, pomodoro: SAMPLE.pomodoro })).toBe("idle");
  });

  it("listens to music, and types along with a model that is writing", () => {
    const music = { ...quiet, media: { ...quiet.media, playing: true } };
    expect(moodOf(music)).toBe("music");
    const writing = { ...music, stats: { ...music.stats, engines: [{ name: "Basalt", running: true, tokensPerSec: 42.6 }] } };
    expect(moodOf(writing)).toBe("typing");
    // An engine that is loaded but not writing is not typing.
    expect(moodOf({ ...music, stats: { ...music.stats, engines: [{ name: "Basalt", running: true }] } })).toBe("music");
  });

  it("puts a hot GPU above the rest, and work that just ended above everything", () => {
    const hot = { ...quiet, media: { ...quiet.media, playing: true }, stats: { ...quiet.stats, gpus: [{ ...SAMPLE.stats.gpus[0]!, tempC: 84 }] } };
    expect(moodOf(hot)).toBe("hot");
    const rest = phaseOver(SAMPLE.pomodoro);
    expect(moodOf({ ...hot, pomodoro: rest })).toBe("cheer");
    expect(moodOf({ ...hot, pomodoro: stopTimer(SAMPLE.pomodoro) })).toBe("cheer");
    // Nobody cheers for the end of a break.
    expect(moodOf({ ...hot, pomodoro: phaseOver(rest) })).toBe("hot");
  });

  it("does not call a GPU hot when its temperature is unknown", () => {
    expect(moodOf({ ...quiet, stats: { ...quiet.stats, gpus: [{ ...SAMPLE.stats.gpus[0]!, tempC: undefined }] } })).toBe("nap");
  });

  it("ignores the music and the GPUs while the PC is off", () => {
    const loud = { ...quiet, media: { ...quiet.media, playing: true }, stats: { ...quiet.stats, gpus: [{ ...SAMPLE.stats.gpus[0]!, tempC: 90 }] } };
    expect(moodOf({ ...loud, pcOn: false })).toBe("nap");
    expect(moodOf({ ...loud, pcOn: false, pomodoro: SAMPLE.pomodoro })).toBe("idle");
  });
});

describe("restlessness", () => {
  it("stays awake for a few minutes after a touch, then sleeps", () => {
    expect(restlessness("nap", 0, Infinity)).toBe("awake");
    expect(restlessness("idle", AWAKE_MS - 1, Infinity)).toBe("awake");
    expect(restlessness("idle", AWAKE_MS, Infinity)).toBe("nap");
  });

  it("stirs every few minutes, for a little while", () => {
    const asleep = AWAKE_MS + STIR_EVERY_MS;
    expect(restlessness("nap", asleep - 1, Infinity)).toBe("nap");
    expect(restlessness("nap", asleep, Infinity)).toBe("stir");
    expect(restlessness("nap", asleep + STIR_MS - 1, STIR_MS - 1)).toBe("stir");
    expect(restlessness("nap", asleep + STIR_MS, STIR_MS)).toBe("nap");
    expect(restlessness("nap", asleep + STIR_EVERY_MS, STIR_EVERY_MS)).toBe("stir");
  });

  it("can be told how long to stay awake", () => {
    expect(restlessness("idle", 1999, Infinity, 2000)).toBe("awake");
    expect(restlessness("idle", 2000, Infinity, 2000)).toBe("nap");
    expect(restlessness("idle", 2000 + STIR_EVERY_MS, Infinity, 2000)).toBe("stir");
  });

  it("never sleeps through something louder", () => {
    for (const state of ["typing", "hot", "cheer", "music"] as const) expect(restlessness(state, Infinity, 1e6)).toBe("awake");
  });
});
