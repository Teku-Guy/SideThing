import type { SampleData } from "../data/types";
import { isWriting, tooWarm } from "../data/stats";
import type { MascotState } from "./engine";

export { HOT_C } from "../data/stats";
/** A GPU is running hot. How busy it is does not matter here. */
export const anyGpuTooWarm = (stats: Pick<SampleData["stats"], "gpus">): boolean => stats.gpus.some((gpu) => tooWarm(gpu.tempC));

/** The names of the models writing right now. */
export const writing = (stats: Pick<SampleData["stats"], "engines">): string[] => stats.engines.filter(isWriting).map((engine) => engine.name);

/**
 * What the buddy is doing, from what the PC is doing. The loudest thing wins: a work phase
 * that just ended or a session that was wound up, then a hot GPU, then a model writing, then music. With only the timer running it
 * sits and watches, and with nothing at all going on it naps.
 */
export function moodOf(data: Pick<SampleData, "media" | "pomodoro" | "stats"> & { pcOn?: boolean }): MascotState {
  const { state, turned } = data.pomodoro;
  if (state === "summary" || turned?.to === "break") return "cheer";
  const running = state === "running";
  // With the PC off there is nothing to hear or watch but the timer.
  if (data.pcOn === false) return running ? "idle" : "nap";
  if (anyGpuTooWarm(data.stats)) return "hot";
  if (writing(data.stats).length > 0) return "typing";
  if (data.media.playing) return "music";
  return running ? "idle" : "nap";
}

/** Left alone this long, a buddy with nothing louder going on falls asleep. */
export const AWAKE_MS = 4 * 60_000;
/** Asleep this long, it stirs: awake for a little, and off again. */
export const STIR_EVERY_MS = 4 * 60_000;
export const STIR_MS = 20_000;

/**
 * Whether a calm buddy is awake, asleep, or stirring in between. A louder mood is always awake.
 * `msSinceLastStir` counts from when the last stir began, and is Infinity when it has not
 * stirred since the last touch or turn. `awakeMs` is how long it stays awake after one.
 */
export function restlessness(state: MascotState, msSinceInput: number, msSinceLastStir: number, awakeMs: number = AWAKE_MS): "awake" | "nap" | "stir" {
  if ((state !== "idle" && state !== "nap") || msSinceInput < awakeMs) return "awake";
  if (msSinceLastStir < STIR_MS) return "stir";
  return Math.min(msSinceLastStir, msSinceInput - awakeMs) >= STIR_EVERY_MS ? "stir" : "nap";
}
