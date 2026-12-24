import type { Engine, Gpu, Reading, Stats } from "../data/types";
import { clamp, finite } from "./standin";

/** Loads stay within this many points of their level. */
const LOAD_SPAN = 8;
/**
 * Degrees a GPU gains for each point of load. With LOAD_SPAN this moves a temperature by at most
 * three degrees, so drifting alone never takes the sample's GPU over the buddy's "hot" mark.
 */
const DEG_PER_LOAD = 0.36;
const WATTS_PER_LOAD = 3;

/** Numbers from 0 up to 1, the same ones for the same seed (mulberry32). */
export function randoms(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tenth = (value: number) => Math.round(value * 10) / 10;

/** The sparkline moves one place left and gains the new reading. */
const shifted = (history: number[], reading: Reading) => (history.length === 0 || reading === undefined ? history : [...history.slice(1), reading]);

/**
 * One step of made-up movement in the stats. Every reading wanders and is pulled back towards
 * `level`, the stats as the scene set them, so they look alive and still mean the same thing: a
 * hot GPU stays hot, and a resting one stays cool. The same `seed` always gives the same step.
 * A reading that is not known stays so.
 */
export function drift(stats: Stats, level: Stats, seed: number): Stats {
  const random = randoms(seed);
  /** A step from `value`, a fifth of the way back to `home`, plus up to `jump` either way. */
  const walk = (value: number, home: number, jump: number, span: number) => {
    const from = Number.isFinite(value) ? value : home;
    return clamp(from + (home - from) * 0.2 + (random() * 2 - 1) * jump, home - span, home + span);
  };
  const load = (value: Reading, home: Reading): Reading =>
    value === undefined || home === undefined ? undefined : Math.round(clamp(walk(value, finite(home), 4, LOAD_SPAN), 0, 100));

  const cpuLoad = load(stats.cpuLoad, level.cpuLoad);
  const ramTotalGb = stats.ramTotalGb === undefined ? undefined : Math.max(0, finite(stats.ramTotalGb));
  const ramUsedGb =
    stats.ramUsedGb === undefined || level.ramUsedGb === undefined
      ? undefined
      : tenth(clamp(walk(stats.ramUsedGb, finite(level.ramUsedGb), 0.15, 0.8), 0, ramTotalGb ?? Infinity));
  const ramShare = ramUsedGb === undefined || ramTotalGb === undefined ? undefined : ramTotalGb > 0 ? Math.round((ramUsedGb / ramTotalGb) * 100) : 0;

  const gpuStep = (gpu: Gpu, i: number): Gpu => {
    const home = level.gpus[i] ?? gpu;
    const now = load(gpu.load, home.load);
    const above = now === undefined ? 0 : now - finite(home.load);
    const next: Gpu = {
      ...gpu,
      load: now,
      history: shifted(gpu.history, now),
      watts: gpu.watts === undefined || home.watts === undefined ? undefined : Math.round(Math.max(0, finite(home.watts) + above * WATTS_PER_LOAD)),
    };
    // A GPU that reports no temperature still reports none.
    if (gpu.tempC === undefined || home.tempC === undefined) return next;
    // Heat follows the load slowly: a tenth of the way on each step.
    const target = finite(home.tempC) + above * DEG_PER_LOAD;
    const from = Number.isFinite(gpu.tempC) ? gpu.tempC : target;
    return { ...next, tempC: tenth(from + (target - from) * 0.1) };
  };

  const engineStep = (engine: Engine, i: number): Engine => {
    const rate = level.engines[i]?.tokensPerSec ?? 0;
    if (!engine.running || !(finite(rate) > 0)) return engine;
    // Never down to 0, which would mean that it stopped writing.
    return { ...engine, tokensPerSec: Math.max(0.1, tenth(walk(engine.tokensPerSec ?? rate, rate, rate * 0.06, rate * 0.15))) };
  };

  return {
    ...stats,
    cpuLoad,
    cpuHistory: shifted(stats.cpuHistory, cpuLoad),
    ramUsedGb,
    ramHistory: shifted(stats.ramHistory, ramShare),
    gpus: stats.gpus.map(gpuStep),
    engines: stats.engines.map(engineStep),
  };
}
