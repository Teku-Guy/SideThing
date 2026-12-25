import { known, listOf, placesOf, textOf } from "./odd";
import type { Engine, Gpu, Stats } from "./types";
import { degrees, NOT_RUNNING, READY, UNKNOWN } from "./words";

/** A GPU loaded this much, in percent, is working hard enough for the warning colour. */
export const HOT_LOAD = 85;
/** A GPU at this temperature, in degrees Celsius, is hot whatever its load. */
export const HOT_C = 80;
/** Every look has room for this many GPUs beside the CPU and the memory. */
export const GPUS_SHOWN = 2;
/** Every look has room for this many engines. */
export const ENGINES_SHOWN = 2;

/** No amount on these screens has more digits than this, so a broken one cannot fill a card. */
const AMOUNT_MAX = 9999;

/**
 * True when a GPU should be drawn in the warning colour: its load or its temperature is high.
 * A load or a temperature that is not known never makes it hot.
 */
export function isHot(gpu: Pick<Gpu, "load" | "tempC">): boolean {
  return (known(gpu.load) ?? 0) >= HOT_LOAD || (known(gpu.tempC) ?? 0) >= HOT_C;
}

/**
 * A load as a number from 0 to 100, for sums. Over 100 is 100. Undefined when it is not known,
 * which is not the same as 0: write it with `percent()` and draw it with `loadShare()`.
 */
export function reading(load: number | undefined): number | undefined {
  return known(load, 100);
}

/** How much of a bar, ring or arc a load fills, 0 to 1. One that is not known fills nothing. */
export function loadShare(load: number | undefined): number {
  return (reading(load) ?? 0) / 100;
}

/** A load as a whole number without its sign, for a look that sets the % smaller: "23". "–" when not known. */
export function whole(load: number | undefined): string {
  const value = reading(load);
  return value === undefined ? UNKNOWN : String(Math.round(value));
}

/** A load as a whole percent: "23%", never over "100%". "–" on its own when not known. */
export function percent(load: number | undefined): string {
  const text = whole(load);
  return text === UNKNOWN ? text : `${text}%`;
}

/**
 * An amount with one decimal at most and no trailing zero: "21.2", "32", "42.6". "–" when it is
 * not known. Never over `max`, for a part of something: `amount(used, total)`.
 */
export function amount(value: number | undefined, max?: number): string {
  const part = known(known(value, max), AMOUNT_MAX);
  return part === undefined ? UNKNOWN : String(Math.round(part * 10) / 10);
}

/** A GPU's temperature: "71°". "" when the machine reports none, or one that makes no sense. */
export function temperature(gpu: Pick<Gpu, "tempC">): string {
  return degrees(gpu.tempC);
}

/**
 * The line under a GPU's figure: "71° · 21.4 of 24 GB", and with `withWatts` "71° · 21.4 of 24 GB
 * · 312 W". The temperature comes first, so it is never the part a narrow card cuts off. A part
 * that is not known is left out; with nothing known at all the line is "–".
 */
export function gpuDetail(gpu: Gpu, { withWatts = false }: { withWatts?: boolean } = {}): string {
  const used = known(gpu.usedGb);
  const total = known(gpu.totalGb) || undefined;
  const memory =
    total !== undefined ? `${amount(used, total)} of ${amount(total)} GB` : used !== undefined ? `${amount(used)} GB` : "";
  const watts = known(gpu.watts, AMOUNT_MAX);
  const power = withWatts && watts !== undefined ? `${Math.round(watts)} W` : "";
  return [temperature(gpu), memory, power].filter(Boolean).join(" · ") || UNKNOWN;
}

/** The line under the CPU's figure: "16 threads", "1 thread". "–" when the count is not known or 0. */
export function cpuDetail(stats: Pick<Stats, "cpuThreads">): string {
  const threads = Math.round(known(stats.cpuThreads, AMOUNT_MAX) ?? 0);
  return threads === 0 ? UNKNOWN : `${threads} ${threads === 1 ? "thread" : "threads"}`;
}

/** The line under the memory's figure: "of 32 GB". "–" when the total is not known or 0. */
export function ramDetail(stats: Pick<Stats, "ramTotalGb">): string {
  return known(stats.ramTotalGb) ? `of ${amount(stats.ramTotalGb)} GB` : UNKNOWN;
}

/**
 * How full the memory is, 0 to 100, not rounded. Undefined when the use or the total is not known
 * or the total is 0. Goes straight into `percent()` and `loadShare()`.
 */
export function ramPercent(stats: Pick<Stats, "ramUsedGb" | "ramTotalGb">): number | undefined {
  const used = known(stats.ramUsedGb);
  const total = known(stats.ramTotalGb);
  return used !== undefined && total ? reading((used / total) * 100) : undefined;
}

/** A list cut to the places there are, and how many were left off. */
export interface Shown<T> {
  shown: T[];
  more: number;
}

/** The first `max` of a list. Only when they do not all fit are they put in order first. */
function fit<T>(all: readonly T[], max: number, order: (a: T, b: T) => number): Shown<T> {
  const places = placesOf(max);
  const shown = all.length > places ? [...all].sort(order).slice(0, places) : [...all];
  return { shown, more: all.length - shown.length };
}

/**
 * The GPUs to draw, and how many are left off. While they all fit they keep the machine's order.
 * When they do not, the ones that matter come first: hot ones, then by load, then by temperature.
 * No list, or an odd `max`, gives an empty `shown`.
 */
export function gpusToShow(stats: Pick<Stats, "gpus">, max: number = GPUS_SHOWN): Shown<Gpu> {
  return fit(
    listOf(stats.gpus),
    max,
    (a, b) =>
      Number(isHot(b)) - Number(isHot(a)) ||
      loadShare(b.load) - loadShare(a.load) ||
      (known(b.tempC) ?? 0) - (known(a.tempC) ?? 0),
  );
}

/** True when an engine is writing: it is up and has a rate that does not round to 0. The one meaning of "is writing". */
export function isWriting(engine: Pick<Engine, "running" | "tokensPerSec">): boolean {
  return engine.running && Number(amount(engine.tokensPerSec)) > 0;
}

/**
 * The engines to draw, and how many are left off. While they all fit they keep their order. When
 * they do not, the ones writing come first, then the ones that are ready, then the stopped ones.
 * No list, or an odd `max`, gives an empty `shown`.
 */
export function enginesToShow(stats: Pick<Stats, "engines">, max: number = ENGINES_SHOWN): Shown<Engine> {
  const rank = (engine: Engine) => (isWriting(engine) ? 2 : engine.running ? 1 : 0);
  return fit(listOf(stats.engines), max, (a, b) => rank(b) - rank(a));
}

/**
 * Which reading is working hardest, as its place in the row every look draws: 0 is the CPU, 1 the
 * memory, 2 and up the GPUs in the order `gpusToShow(stats, maxGpus)` gives them. The buddy stands
 * there. The first of equals wins, a load that is not known counts as 0, and with nothing known it
 * is 0.
 */
export function busiest(stats: Stats, maxGpus: number = GPUS_SHOWN): number {
  const shares = [stats.cpuLoad, ramPercent(stats), ...gpusToShow(stats, maxGpus).shown.map((gpu) => gpu.load)].map(loadShare);
  return shares.indexOf(Math.max(...shares));
}

/**
 * A GPU's name without its maker, so that two cards never both trail off as "NVIDIA…":
 * "NVIDIA GeForce RTX 4090" is "RTX 4090", "AMD Radeon RX 7900 XTX" is "RX 7900 XTX". A brand is
 * kept when there is no model number after it ("Radeon Graphics"), and a name that is nothing but
 * its maker stays as it is. No name is "GPU".
 */
export function shortGpuName(name: string | undefined): string {
  const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
  const plain = tidy(textOf(name).replace(/\((?:r|tm|c)\)|[®™©]/gi, " "));
  const model = tidy(plain.replace(/\b(?:nvidia|amd|ati|intel)\b(?: corporation\b)?/gi, " ").replace(/(?<=\S)\s+gpu\s*$/i, ""));
  const short = /\d/.test(model) ? tidy(model.replace(/\b(?:geforce|radeon)\b/gi, " ")) : model;
  return short || plain || "GPU";
}

/**
 * What an engine is doing, in one short line: "42.6 tok/s" while it writes, "Ready" when it is up
 * and not writing or gives no rate, "Not running" when it is stopped. Never "0 tok/s".
 */
export function engineLine(engine: Engine): string {
  if (!engine.running) return NOT_RUNNING;
  return isWriting(engine) ? `${amount(engine.tokensPerSec)} tok/s` : READY;
}

/** True when a temperature is at or over the limit. Colour the temperature itself with this, and nothing else. */
export function tooWarm(tempC: number | undefined): boolean {
  return typeof tempC === "number" && Number.isFinite(tempC) && tempC >= HOT_C;
}

/** True when a load is at or over the busy limit. A busy bar may take the warning colour; busy is not hot. */
export function busy(load: number | undefined): boolean {
  return typeof load === "number" && Number.isFinite(load) && load >= HOT_LOAD;
}
