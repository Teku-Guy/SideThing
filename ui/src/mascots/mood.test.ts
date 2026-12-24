import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { moodOf } from "./mood";

describe("moodOf", () => {
  const quiet = {
    media: { ...SAMPLE.media, playing: false },
    pomodoro: { ...SAMPLE.pomodoro, running: false },
    stats: { ...SAMPLE.stats, engines: [], gpus: SAMPLE.stats.gpus.map((gpu) => ({ ...gpu, tempC: 40 })) },
  };

  it("naps when nothing is going on, and watches while only the timer runs", () => {
    expect(moodOf(quiet)).toBe("nap");
    expect(moodOf({ ...quiet, pomodoro: { ...quiet.pomodoro, running: true } })).toBe("idle");
  });

  it("listens to music, and types along with a model that is writing", () => {
    const music = { ...quiet, media: { ...quiet.media, playing: true } };
    expect(moodOf(music)).toBe("music");
    const writing = { ...music, stats: { ...music.stats, engines: [{ name: "Basalt", running: true, tokensPerSec: 42.6 }] } };
    expect(moodOf(writing)).toBe("typing");
    // An engine that is loaded but not writing is not typing.
    expect(moodOf({ ...music, stats: { ...music.stats, engines: [{ name: "Basalt", running: true }] } })).toBe("music");
  });

  it("puts a hot GPU above the rest, and a block that just ended above everything", () => {
    const hot = { ...quiet, media: { ...quiet.media, playing: true }, stats: { ...quiet.stats, gpus: [{ ...SAMPLE.stats.gpus[0]!, tempC: 84 }] } };
    expect(moodOf(hot)).toBe("hot");
    expect(moodOf({ ...hot, pomodoro: { ...hot.pomodoro, finished: 0 } })).toBe("cheer");
  });

  it("does not call a GPU hot when its temperature is unknown", () => {
    expect(moodOf({ ...quiet, stats: { ...quiet.stats, gpus: [{ ...SAMPLE.stats.gpus[0]!, tempC: undefined }] } })).toBe("nap");
  });

  it("ignores the music and the GPUs while the PC is off", () => {
    const loud = { ...quiet, media: { ...quiet.media, playing: true }, stats: { ...quiet.stats, gpus: [{ ...SAMPLE.stats.gpus[0]!, tempC: 90 }] } };
    expect(moodOf({ ...loud, pcOn: false })).toBe("nap");
    expect(moodOf({ ...loud, pcOn: false, pomodoro: { ...loud.pomodoro, running: true } })).toBe("idle");
  });
});
