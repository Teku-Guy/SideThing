import type { SampleData } from "../data/types";
import type { MascotState } from "./engine";

/** A GPU at or above this is running hot. */
export const HOT_C = 80;

/**
 * What the buddy is doing, from what the PC is doing. The loudest thing wins: a block that
 * just ended, then a hot GPU, then a model writing, then music. With only the timer running it
 * sits and watches, and with nothing at all going on it naps.
 */
export function moodOf(data: Pick<SampleData, "media" | "pomodoro" | "stats"> & { pcOn?: boolean }): MascotState {
  if (data.pomodoro.finished !== undefined) return "cheer";
  // With the PC off there is nothing to hear or watch but the timer.
  if (data.pcOn === false) return data.pomodoro.running ? "idle" : "nap";
  if (data.stats.gpus.some((gpu) => (gpu.tempC ?? 0) >= HOT_C)) return "hot";
  if (data.stats.engines.some((engine) => engine.running && (engine.tokensPerSec ?? 0) > 0)) return "typing";
  if (data.media.playing) return "music";
  return data.pomodoro.running ? "idle" : "nap";
}
