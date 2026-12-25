// @ts-expect-error The app has no Node types: this test runs in Node, the app never does.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { phaseOver, setupTimer } from "../state/timer";
import type { DeckTile, SampleData } from "../data/types";
import { reactionFor, REACTIONS } from "./reactions";

const quiet: SampleData = {
  ...SAMPLE,
  pomodoro: setupTimer(SAMPLE.pomodoro),
  stats: { ...SAMPLE.stats, engines: [{ name: "Basalt", running: true }], gpus: SAMPLE.stats.gpus.map((gpu) => ({ ...gpu, tempC: 50 })) },
};
const withTile = (data: SampleData, status?: DeckTile["status"]): SampleData => ({
  ...data,
  deck: { ...data.deck, pages: data.deck.pages.map((page, p) => ({ ...page, tiles: page.tiles.map((tile, t) => (p === 0 && t === 0 ? { ...tile, status } : tile)) })) },
});
const running: SampleData = { ...quiet, pomodoro: SAMPLE.pomodoro };
const heated: SampleData = { ...quiet, stats: { ...quiet.stats, gpus: quiet.stats.gpus.map((gpu) => ({ ...gpu, tempC: 85 })) } };
const typing: SampleData = { ...quiet, stats: { ...quiet.stats, engines: [{ name: "Basalt", running: true, tokensPerSec: 30 }] } };
const nextTrack: SampleData = { ...quiet, media: { ...quiet.media, title: "Another one", playing: true } };

describe("reactionFor", () => {
  it("does nothing while nothing happens, or as things end", () => {
    expect(reactionFor(quiet, quiet)).toBeNull();
    expect(reactionFor(quiet, { ...quiet, media: { ...quiet.media, positionSec: 99, volume: 0.1 } })).toBeNull();
    for (const over of [running, heated, typing]) expect(reactionFor(over, quiet)).toBeNull();
    expect(reactionFor(quiet, { ...quiet, media: { ...quiet.media, title: "", playing: false } })).toBeNull();
  });

  it("has one for each thing that can start", () => {
    expect(reactionFor(quiet, nextTrack)).toBe("bounce");
    expect(reactionFor(quiet, running)).toBe("stand");
    expect(reactionFor(quiet, heated)).toBe("fan");
    expect(reactionFor(quiet, typing)).toBe("lean-in");
    expect(reactionFor(withTile(quiet, "running"), withTile(quiet, "ok"))).toBe("nod");
    expect(reactionFor(withTile(quiet, "running"), withTile(quiet, "failed"))).toBe("flinch");
  });

  it("nods once for a tile, not for as long as it says it is done", () => {
    expect(reactionFor(withTile(quiet, "ok"), withTile(quiet, "ok"))).toBeNull();
    expect(reactionFor(withTile(quiet, "ok"), withTile(quiet, "running"))).toBeNull();
  });

  it("does not nod for tiles that were not there before", () => {
    expect(reactionFor({ ...quiet, deck: { ...quiet.deck, pages: [] } }, withTile(quiet, "ok"))).toBeNull();
  });

  it("stands up for work, whether it was started or a break ran out, and not for a break", () => {
    const at = (pomodoro: SampleData["pomodoro"]): SampleData => ({ ...quiet, pomodoro });
    const rest = phaseOver(SAMPLE.pomodoro);
    expect(reactionFor(running, at(rest))).toBeNull();
    expect(reactionFor(at(rest), at(phaseOver(rest)))).toBe("stand");
  });

  it("does the most pressing one when several come at once", () => {
    const all = { ...withTile(heated, "failed"), pomodoro: running.pomodoro, media: nextTrack.media };
    expect(reactionFor(withTile(quiet, "running"), all)).toBe("flinch");
    expect(reactionFor(withTile(quiet, "failed"), all)).toBe("fan");
  });

  it("takes no notice of what comes with the PC, but still of the timer", () => {
    expect(reactionFor({ ...quiet, pcOn: false }, { ...typing, media: nextTrack.media })).toBeNull();
    expect(reactionFor(quiet, { ...heated, pcOn: false })).toBeNull();
    expect(reactionFor({ ...quiet, pcOn: false }, { ...running, pcOn: false })).toBe("stand");
  });
});

describe("reactions.css", () => {
  const css: string = readFileSync(new URL("./reactions.css", import.meta.url), "utf8");

  it("plays each one for as long as reactions.ts says", () => {
    const rules = [...css.matchAll(/\[data-react="([\w-]+)"\][^{]*\{ animation: cn-react-([\w-]+) ([\d.]+)s [\w-]+ 1 !important; \}/g)];
    expect(rules.map(([, rule, keyframes, seconds]) => [rule, keyframes, Math.round(Number(seconds) * 1000)])).toEqual(Object.entries(REACTIONS).map(([name, ms]) => [name, name, ms]));
  });

  it("has keyframes for each, that move only transform", () => {
    const frames = css.split("\n").filter((line) => line.startsWith("@keyframes"));
    expect(frames.map((line) => /cn-react-([\w-]+)/.exec(line)?.[1]).sort()).toEqual(Object.keys(REACTIONS).sort());
    expect(new Set(frames.flatMap((line) => [...line.matchAll(/([\w-]+):/g)].map((match) => match[1])))).toEqual(new Set(["transform"]));
  });
});
