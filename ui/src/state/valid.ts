import { readingOf } from "../data/clock";
import { DECK_TILES } from "../data/deck";
import { inSession, LONGEST_BLOCK_MIN } from "../data/pomodoro";
import type { DeckTile, PomodoroTimer, SampleData } from "../data/types";
import { MAX_AMOUNT, MAX_HISTORY, MAX_ITEMS, MAX_ROUNDS, MAX_TEXT } from "./normalise";

/**
 * The contract every screen relies on, checked from the outside: what `normalise()` promises. For
 * tests, and for looking into odd data by hand. The screens never call it.
 */

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown) => typeof value === "string" && value.length <= MAX_TEXT;
const within = (value: unknown, low: number, high: number) => typeof value === "number" && value >= low && value <= high;
/** A list of at most `max`, with no holes, of which every entry passes. */
const all = <T>(list: readonly T[], max: number, check: (one: T) => boolean) => Array.isArray(list) && list.length <= max && Array.from(list).every(check);
/** Not known, or in range. */
const measured = (value: unknown, high = MAX_AMOUNT) => value === undefined || within(value, 0, high);
const history = (list: readonly number[]) => all(list, MAX_HISTORY, (one) => within(one, 0, 100));
/** The place of an entry in a list of `count`, or 0 in an empty one. */
const place = (value: unknown, count: number) => Number.isInteger(value) && within(value, 0, Math.max(0, count - 1));

const tileOk = (tile: DeckTile) =>
  isObject(tile) && isText(tile.id) && tile.id !== "" && isText(tile.label) && isText(tile.icon) &&
  [undefined, "running", "ok", "failed"].includes(tile.status) &&
  [tile.message, tile.result].every((one) => one === undefined || isText(one)) &&
  [undefined, true].includes(tile.hold);

const rounds = (value: unknown, low: number) => Number.isInteger(value) && within(value, low, MAX_ROUNDS);
/** A length in minutes. 0, for not known, only while a session runs or is paused. */
const minutes = (value: number, timer: PomodoroTimer) => within(value, 1, LONGEST_BLOCK_MIN) || (value === 0 && inSession(timer));

/** The parts of the data that break the contract, by name. None is valid data; an empty list or text is valid too. */
export function faults(data: SampleData): string[] {
  if (!isObject(data)) return ["data"];
  const parts = (["media", "pomodoro", "stats", "deck"] as const).filter((name) => !isObject(data[name]));
  if (parts.length > 0) return parts;
  const { media, pomodoro, stats, deck } = data;
  const lists = { gpus: stats.gpus, engines: stats.engines, pages: deck.pages, tiles: deck.tiles, recent: deck.recent };
  const missing = Object.entries(lists).filter(([, list]) => !Array.isArray(list)).map(([name]) => name);
  if (missing.length > 0) return missing;
  const checks: Record<string, boolean> = {
    pcOn: typeof data.pcOn === "boolean",
    link:
      (data.link === undefined || (["ok", "connecting", "pairing", "attention", "unreachable", "off"].includes(data.link) && (data.link === "ok") === data.pcOn)) &&
      (data.linkReason === undefined || (data.link === "attention" && isText(data.linkReason))),
    stale: data.staleSec === undefined || (Number.isInteger(data.staleSec) && measured(data.staleSec)),
    clock: data.clock === undefined || readingOf(data.clock) !== undefined,
    media: [media.title, media.artist, media.device, media.app, media.output].every(isText) && typeof media.playing === "boolean",
    mediaNumbers: within(media.positionSec, 0, MAX_AMOUNT) && within(media.durationSec, 0, MAX_AMOUNT) && within(media.volume, 0, 1) && [undefined, false].includes(media.volumeKnown),
    timer:
      ["setup", "running", "paused", "summary"].includes(pomodoro.state) && ["work", "break"].includes(pomodoro.phase) &&
      isText(pomodoro.endsAt) && (pomodoro.endsAt === "" || pomodoro.state === "running"),
    lengths: minutes(pomodoro.workMin, pomodoro) && minutes(pomodoro.breakMin, pomodoro),
    timeLeft: within(pomodoro.leftSec, 0, LONGEST_BLOCK_MIN * 60) && (inSession(pomodoro) || pomodoro.leftSec === (pomodoro.kind === "stopwatch" ? 0 : pomodoro.workMin * 60)),
    rounds: rounds(pomodoro.round, 1) && rounds(pomodoro.roundsDone, 0) && within(pomodoro.focusedSec, 0, MAX_AMOUNT) && within(pomodoro.ranSec, 0, MAX_AMOUNT),
    turned: pomodoro.turned === undefined || (pomodoro.state === "running" && pomodoro.turned.to === pomodoro.phase && rounds(pomodoro.turned.round, 1)),
    kind: [undefined, "countdown", "stopwatch"].includes(pomodoro.kind) && (!pomodoro.kind || pomodoro.phase === "work"),
    confirmStop: pomodoro.confirmStop === undefined || (pomodoro.confirmStop === true && inSession(pomodoro)),
    summary:
      (pomodoro.summary !== undefined) === (pomodoro.state === "summary") &&
      (pomodoro.summary === undefined || (rounds(pomodoro.summary.rounds, 0) && within(pomodoro.summary.focusedSec, 0, MAX_AMOUNT) && within(pomodoro.summary.shownSec, 0, MAX_AMOUNT))),
    cpu: isText(stats.pc) && measured(stats.cpuLoad, 100) && history(stats.cpuHistory),
    threads: stats.cpuThreads === undefined || (Number.isInteger(stats.cpuThreads) && measured(stats.cpuThreads)),
    ram: measured(stats.ramUsedGb) && measured(stats.ramTotalGb) && history(stats.ramHistory),
    gpus: all(
      stats.gpus,
      MAX_ITEMS,
      (gpu) =>
        isObject(gpu) && isText(gpu.name) && measured(gpu.load, 100) && history(gpu.history) && measured(gpu.tempC, 150) &&
        [gpu.usedGb, gpu.totalGb, gpu.watts].every((one) => measured(one)),
    ),
    engines: all(
      stats.engines,
      MAX_ITEMS,
      (one) => isObject(one) && isText(one.name) && typeof one.running === "boolean" && measured(one.tokensPerSec) && (one.model === undefined || isText(one.model)),
    ),
    deck: isText(deck.greeting) && all(deck.recent, MAX_ITEMS, isText) && all(deck.tiles, DECK_TILES, tileOk),
    pages: all(deck.pages, MAX_ITEMS, (page) => isObject(page) && isText(page.name) && all(page.tiles, DECK_TILES, tileOk)),
    page: place(deck.page, deck.pages.length),
  };
  return Object.keys(checks).filter((name) => !checks[name]);
}

/** True when the screens can draw this data without a check of their own. */
export const isValidSampleData = (data: unknown): data is SampleData => faults(data as SampleData).length === 0;
