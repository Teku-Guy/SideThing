import { elapsedShare, timeLeft } from "../data/pomodoro";
import type { SampleData } from "../data/types";
import type { MascotState } from "./engine";

/** What stands in the Buddy home right now. Null or false is not there. */
export interface HomeProps {
  /** A desk with a laptop, and which model is writing. `rate` is missing when it is not known. */
  laptop: { engine: string; rate?: string } | null;
  /** A speaker, and what is playing. */
  speaker: { title: string; artist: string } | null;
  /** The running block: the time left, "Work · 1 of 3", and the share gone, 0 to 1. */
  timer: { left: string; caption: string; share: number } | null;
  /** The hottest GPU, in whole degrees Celsius. */
  heat: { tempC: number } | null;
  /** A lamp turned low, and the window shade down. */
  lamp: boolean;
  /** The PC that is off or asleep. */
  asleep: string | null;
}

/**
 * Which props the home shows. The buddy does one thing at a time, so its mood picks one of the
 * laptop, the speaker, the thermometer and the lamp. The timer runs beside any of them, and
 * the PC being off is worth saying whatever the mood.
 */
export function propsFor(mood: MascotState, data: Pick<SampleData, "media" | "pomodoro" | "stats" | "pcOn">): HomeProps {
  const { media, pomodoro, stats, pcOn } = data;
  const writing = stats.engines.find((engine) => engine.running && (engine.tokensPerSec ?? 0) > 0);
  const temps = stats.gpus.flatMap((gpu) => (Number.isFinite(gpu.tempC) ? [gpu.tempC as number] : []));
  const block = pomodoro.blocks[pomodoro.current];
  const rate = writing?.tokensPerSec;
  return {
    laptop: pcOn && mood === "typing" && writing ? { engine: writing.name, rate: Number.isFinite(rate) ? String(Math.round((rate ?? 0) * 10) / 10) : undefined } : null,
    speaker: pcOn && mood === "music" ? { title: media.title, artist: media.artist } : null,
    timer:
      pomodoro.running && block
        ? {
            left: timeLeft(pomodoro.leftSec),
            caption: `${block.kind === "break" ? "Break" : "Work"} · ${pomodoro.current + 1} of ${pomodoro.blocks.length}`,
            share: elapsedShare(block.minutes * 60, pomodoro.leftSec),
          }
        : null,
    heat: pcOn && mood === "hot" && temps.length > 0 ? { tempC: Math.round(Math.max(...temps)) } : null,
    lamp: mood === "nap",
    asleep: pcOn ? null : stats.pc,
  };
}

/** The window is dark from seven in the evening to six in the morning. */
export const isNight = (hour: number): boolean => hour >= 19 || hour < 6;

export type PasserKind = "plane" | "leaf" | "firefly";
export type Side = "left" | "right";
export interface Passer {
  kind: PasserKind;
  /** The side it comes in from. */
  from: Side;
}

/** How long a passer-by takes to cross. The keyframes in moments/buddy-home.css take as long. */
export const CROSS_MS = 6000;

/** What crosses the room next, and from where: fireflies only at night, leaves only by day. */
export function nextPasser(night: boolean, random: () => number): Passer {
  const kinds: readonly PasserKind[] = night ? ["firefly", "plane"] : ["leaf", "plane"];
  return { kind: kinds[Math.floor(random() * kinds.length)] ?? "plane", from: random() < 0.5 ? "left" : "right" };
}

/** The wait before the next passer-by: 20 to 40 seconds. */
export const nextPasserGapMs = (random: () => number): number => 20_000 + random() * 20_000;

/** Where a passer-by's middle starts, and how far it goes, across the stage (moments/buddy-home.css). */
const CROSS_FROM = -40;
const CROSS_WIDTH = 880;

/** The share of its crossing, 0 to 1, at which a passer-by is level with `x` on the stage. */
export function crossShare(from: Side, x: number): number {
  const share = Math.min(1, Math.max(0, (x - CROSS_FROM) / CROSS_WIDTH));
  return from === "left" ? share : 1 - share;
}

/** How often the dimmed home moves a little, so no line stays burnt into the screen. */
export const DRIFT_EVERY_MS = 3 * 60_000;
/** The furthest it goes from its place either way, in pixels. */
export const DRIFT_MAX = 24;
export interface Drift {
  x: number;
  y: number;
}

/** The next place in a slow walk at random: 8 to 12 pixels on, turned back at the edge. */
export function nextDrift({ x, y }: Drift, random: () => number): Drift {
  const step = 8 + random() * 4;
  const way = random() * 2 * Math.PI;
  const turn = (at: number, by: number) => Math.round(Math.abs(at + by) > DRIFT_MAX ? at - by : at + by);
  return { x: turn(x, Math.cos(way) * step), y: turn(y, Math.sin(way) * step) };
}
