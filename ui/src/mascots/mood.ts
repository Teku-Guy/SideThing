import type { SampleData } from "../data/types";
import type { MascotState } from "./engine";

/** A GPU at or above this is running hot. */
export const HOT_C = 80;
export const isHot = (stats: Pick<SampleData["stats"], "gpus">): boolean => stats.gpus.some((gpu) => (gpu.tempC ?? 0) >= HOT_C);

/** The names of the models writing right now. */
export const writing = (stats: Pick<SampleData["stats"], "engines">): string[] => stats.engines.filter((engine) => engine.running && (engine.tokensPerSec ?? 0) > 0).map((engine) => engine.name);

/**
 * What the buddy is doing, from what the PC is doing. The loudest thing wins: a block that
 * just ended, then a hot GPU, then a model writing, then music. With only the timer running it
 * sits and watches, and with nothing at all going on it naps.
 */
export function moodOf(data: Pick<SampleData, "media" | "pomodoro" | "stats"> & { pcOn?: boolean }): MascotState {
  if (data.pomodoro.finished !== undefined) return "cheer";
  // With the PC off there is nothing to hear or watch but the timer.
  if (data.pcOn === false) return data.pomodoro.running ? "idle" : "nap";
  if (isHot(data.stats)) return "hot";
  if (writing(data.stats).length > 0) return "typing";
  if (data.media.playing) return "music";
  return data.pomodoro.running ? "idle" : "nap";
}

/** Left alone this long, a buddy with nothing louder going on falls asleep. */
export const AWAKE_MS = 4 * 60_000;
/** Asleep this long, it stirs: awake for a little, and off again. */
export const STIR_EVERY_MS = 4 * 60_000;
export const STIR_MS = 20_000;

/**
 * Whether a calm buddy is awake, asleep, or stirring in between. A louder mood is always awake.
 * `msSinceLastStir` counts from when the last stir began, and is Infinity when it has not
 * stirred since the last touch or turn.
 */
export function restlessness(state: MascotState, msSinceInput: number, msSinceLastStir: number): "awake" | "nap" | "stir" {
  if ((state !== "idle" && state !== "nap") || msSinceInput < AWAKE_MS) return "awake";
  if (msSinceLastStir < STIR_MS) return "stir";
  return Math.min(msSinceLastStir, msSinceInput - AWAKE_MS) >= STIR_EVERY_MS ? "stir" : "nap";
}
