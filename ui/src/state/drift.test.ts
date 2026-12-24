import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import type { Stats } from "../data/types";
import { HOT_C } from "../mascots/mood";
import { drift } from "./drift";
import { SCENES } from "./scenes";

const LEVEL = SAMPLE.stats;

function run(steps: number, level: Stats, from = level): Stats[] {
  const all: Stats[] = [];
  let stats = from;
  for (let i = 0; i < steps; i++) all.push((stats = drift(stats, level, i)));
  return all;
}

const temps = (all: Stats[]) => all.map((stats) => stats.gpus[0]!.tempC!);

describe("the moving stats", () => {
  it("move, and the same way every time", () => {
    const all = run(50, LEVEL);
    expect(run(50, LEVEL)).toEqual(all);
    expect(new Set(all.map((stats) => stats.cpuLoad)).size).toBeGreaterThan(4);
    expect(new Set(all.map((stats) => stats.engines[0]!.tokensPerSec)).size).toBeGreaterThan(4);
    expect(new Set(temps(all)).size).toBeGreaterThan(2);
  });

  it("stay in their ranges for a long time", () => {
    for (const { stats: level } of [SAMPLE, SCENES.quiet(SAMPLE), SCENES.hot(SAMPLE)]) {
      for (const stats of run(3000, level)) {
        const shares = [stats.cpuLoad, ...stats.cpuHistory, ...stats.ramHistory, ...stats.gpus.flatMap((gpu) => [gpu.load, ...gpu.history])];
        expect(shares.every((share) => share! >= 0 && share! <= 100)).toBe(true);
        expect(stats.ramUsedGb).toBeGreaterThan(0);
        expect(stats.ramUsedGb).toBeLessThanOrEqual(stats.ramTotalGb!);
        expect(stats.gpus.every((gpu) => gpu.watts! >= 0 && Number.isFinite(gpu.tempC))).toBe(true);
      }
    }
  });

  it("shift each history one to the left and add the new reading", () => {
    const next = drift(LEVEL, LEVEL, 7);
    expect(next.cpuHistory).toEqual([...LEVEL.cpuHistory.slice(1), next.cpuLoad]);
    expect(next.gpus[0]!.history).toEqual([...LEVEL.gpus[0]!.history.slice(1), next.gpus[0]!.load]);
    expect(next.ramHistory).toEqual([...LEVEL.ramHistory.slice(1), Math.round((next.ramUsedGb! / next.ramTotalGb!) * 100)]);
  });

  it("never make a GPU hot, or cool a hot one, by themselves", () => {
    expect(Math.max(...temps(run(3000, LEVEL)))).toBeLessThan(HOT_C);
    expect(Math.min(...temps(run(3000, SCENES.hot(SAMPLE).stats)))).toBeGreaterThanOrEqual(HOT_C);
  });

  it("let the temperature follow the load slowly", () => {
    const [first, ...rest] = temps(run(60, SCENES.hot(SAMPLE).stats, LEVEL));
    expect(first).toBeLessThan(74);
    expect(rest.at(-1)).toBeGreaterThan(80);
  });

  it("wobble the rate only of an engine that writes, and never stop it", () => {
    for (const stats of run(3000, LEVEL)) expect(stats.engines[0]!.tokensPerSec).toBeGreaterThan(30);
    expect(drift(LEVEL, LEVEL, 1).engines[1]).toEqual(LEVEL.engines[1]);
    const rest = SCENES.quiet(SAMPLE).stats;
    expect(run(20, rest).at(-1)!.engines).toEqual(rest.engines);
  });

  it("leave a reading that is not known as it is", () => {
    const gpu = { ...LEVEL.gpus[0]!, load: undefined, watts: undefined };
    const unknown: Stats = { ...LEVEL, cpuLoad: undefined, ramUsedGb: undefined, gpus: [gpu] };
    const next = drift(unknown, unknown, 3);
    expect(next).toMatchObject({ cpuLoad: undefined, cpuHistory: LEVEL.cpuHistory, ramUsedGb: undefined, ramHistory: LEVEL.ramHistory });
    expect(next.gpus[0]).toStrictEqual(gpu);
    expect(drift({ ...LEVEL, ramTotalGb: undefined }, LEVEL, 3).ramUsedGb).toBeGreaterThan(20);
  });

  it("recover from broken numbers and leave missing ones out", () => {
    const { tempC: _tempC, ...cold } = LEVEL.gpus[1]!;
    const broken: Stats = { ...LEVEL, cpuLoad: Number.NaN, ramUsedGb: Number.NaN, cpuHistory: [], gpus: [{ ...LEVEL.gpus[0]!, load: Number.NaN, tempC: Number.NaN }, cold] };
    const next = drift(broken, LEVEL, 3);
    expect([next.cpuLoad, next.ramUsedGb, next.gpus[0]!.load, next.gpus[0]!.tempC, next.gpus[0]!.watts].every(Number.isFinite)).toBe(true);
    expect(next.cpuHistory).toEqual([]);
    expect(next.gpus[1]).not.toHaveProperty("tempC");
  });
});
