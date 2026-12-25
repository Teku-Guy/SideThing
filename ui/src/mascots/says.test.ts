import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { PET_LINES, sayAbout, SOON_SEC } from "./says";

describe("PET_LINES", () => {
  it("are five different short lines in plain letters", () => {
    expect(new Set(PET_LINES).size).toBe(5);
    for (const line of PET_LINES) expect(line).toMatch(/^[ -~]{1,23}$/);
  });
});

describe("sayAbout", () => {
  const cool = { ...SAMPLE, stats: { ...SAMPLE.stats, gpus: SAMPLE.stats.gpus.map((gpu) => ({ ...gpu, tempC: 50 })) } };

  it("says nothing when nothing worth a glance changed", () => {
    expect(sayAbout(cool, cool)).toBeNull();
    expect(sayAbout(cool, { ...cool, media: { ...cool.media, positionSec: cool.media.positionSec + 1 } })).toBeNull();
  });

  it("names a new track", () => {
    expect(sayAbout(cool, { ...cool, media: { ...cool.media, title: "Glass Garden" } })).toBe("\u266a Glass Garden");
    expect(sayAbout(cool, { ...cool, media: { ...cool.media, title: "" } })).toBeNull();
  });

  it("mentions five minutes left once, as the block crosses it", () => {
    const at = (leftSec: number) => ({ ...cool, pomodoro: { ...cool.pomodoro, leftSec } });
    expect(sayAbout(at(SOON_SEC + 1), at(SOON_SEC))).toBe("5 minutes left");
    expect(sayAbout(at(SOON_SEC), at(SOON_SEC - 1))).toBeNull();
    // A new block that starts under five minutes long is not a block running out.
    expect(sayAbout(at(SOON_SEC + 1), { ...at(120), pomodoro: { ...at(120).pomodoro, current: 1 } })).toBeNull();
  });

  it("says when a GPU gets hot and when it cools, and when a model stops writing", () => {
    const hot = { ...cool, stats: { ...cool.stats, gpus: [{ ...cool.stats.gpus[0]!, tempC: 84 }] } };
    expect(sayAbout(cool, hot)).toBe("Running hot");
    expect(sayAbout(hot, cool)).toBe("Cooled down");
    const idle = { ...cool, stats: { ...cool.stats, engines: cool.stats.engines.map((engine) => ({ ...engine, tokensPerSec: 0 })) } };
    expect(sayAbout(cool, idle)).toBe("Basalt is done");
  });

  it("says when the PC goes and comes back, and nothing else while it is off", () => {
    const off = { ...cool, pcOn: false };
    expect(sayAbout(cool, off)).toBe("Desktop went to sleep");
    expect(sayAbout(off, { ...off, media: { ...off.media, title: "Other" } })).toBeNull();
    expect(sayAbout(off, cool)).toBe("Desktop is back");
  });

  it("does not take a PC it cannot reach for one that sleeps", () => {
    const away = (link: "off" | "unreachable" | "connecting" | "pairing" | "attention") => ({ ...cool, pcOn: false, link });
    expect(sayAbout(cool, away("off"))).toBe("Desktop went to sleep");
    for (const link of ["unreachable", "connecting", "pairing", "attention"] as const) expect(sayAbout(cool, away(link))).toBeNull();
    expect(sayAbout(away("connecting"), { ...cool, link: "ok" })).toBeNull();
    expect(sayAbout(away("unreachable"), { ...cool, link: "ok" })).toBe("Desktop is back");
  });

  it("cheers on a block that starts and one that ends, but not a break", () => {
    const timer = (change: Partial<typeof cool.pomodoro>) => ({ ...cool, pomodoro: { ...cool.pomodoro, blocks: [{ kind: "work" as const, minutes: 25 }, { kind: "break" as const, minutes: 5 }], current: 0, finished: undefined, running: false, ...change } });
    expect(sayAbout(timer({}), timer({ running: true }))).toBe("Let's focus");
    expect(sayAbout(timer({ running: true }), timer({ running: true }))).toBeNull();
    expect(sayAbout(timer({ current: 1 }), timer({ current: 1, running: true }))).toBeNull();
    const ended = timer({ current: 1, finished: 0 });
    expect(sayAbout(timer({ running: true }), ended)).toBe("Nice work!");
    expect(sayAbout(ended, ended)).toBeNull();
    expect(sayAbout(timer({ current: 1, running: true }), timer({ finished: 1 }))).toBeNull();
  });

  it("says when a model starts to write", () => {
    const quiet = { ...cool, stats: { ...cool.stats, engines: cool.stats.engines.map((engine) => ({ ...engine, tokensPerSec: 0 })) } };
    expect(sayAbout(quiet, cool)).toBe("Basalt is on it");
  });
});
