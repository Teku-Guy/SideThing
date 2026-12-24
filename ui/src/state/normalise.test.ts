import { describe, expect, it } from "vitest";
import { MAX_BLOCK_MIN, MIN_BLOCK_MIN } from "../data/pomodoro";
import { SAMPLE } from "../data/sample";
import type { DeckTile, SampleData } from "../data/types";
import { moodOf } from "../mascots/mood";
import { MAX_AMOUNT, MAX_HISTORY, MAX_ITEMS, MAX_TEXT, normalise } from "./normalise";

type Path = (string | number)[];

/** Every field there is, at every depth: ["media"], ["media", "title"], ["stats", "gpus", 0, "load"]... */
function pathsOf(value: unknown, at: Path = []): Path[] {
  if (typeof value !== "object" || value === null) return [at];
  const inside = Object.entries(value).flatMap(([key, one]) => pathsOf(one, [...at, Array.isArray(value) ? Number(key) : key]));
  return at.length === 0 ? inside : [at, ...inside];
}

const MISSING = Symbol("missing");

/** A copy with one field replaced, or taken out. */
function withField(data: unknown, path: Path, value: unknown): unknown {
  const copy = structuredClone(data) as Record<string | number, unknown>;
  let holder = copy;
  for (const key of path.slice(0, -1)) holder = holder[key] as typeof copy;
  const last = path.at(-1)!;
  if (value === MISSING) delete holder[last];
  else holder[last] = value;
  return copy;
}

const ODD: [string, unknown][] = [
  ["missing", MISSING], ["null", null], ["undefined", undefined], ["a number", 7], ["text", "odd"], ["empty text", ""], ["true", true],
  ["a list", [null, 1, "x", {}, []]], ["an object", { length: 3 }], ["a function", () => 1], ["NaN", Number.NaN], ["endless", Infinity],
  ["negative", -5], ["a fraction", 1.5], ["huge", 1e300],
];

const isText = (value: unknown) => typeof value === "string" && value.length <= MAX_TEXT;
const within = (value: unknown, low: number, high: number) => typeof value === "number" && value >= low && value <= high;

/** What is wrong with the data, by name. An empty list is valid data. */
function faults(data: SampleData): string[] {
  const { media, pomodoro, stats, deck } = data;
  const tileOk = (tile: DeckTile) =>
    isText(tile.id) && tile.id !== "" && isText(tile.label) && typeof tile.icon === "string" &&
    [undefined, "running", "ok", "failed"].includes(tile.status) &&
    [tile.message, tile.result].every((one) => one === undefined || isText(one)) && [undefined, true].includes(tile.hold);
  const loads = (list: number[]) => Array.isArray(list) && list.every((one) => within(one, 0, 100));
  const optional = (value: unknown, high: number) => value === undefined || within(value, 0, high);
  const checks: Record<string, boolean> = {
    pcOn: typeof data.pcOn === "boolean",
    media: [media.title, media.artist, media.device, media.app, media.output].every(isText) && typeof media.playing === "boolean",
    mediaNumbers: within(media.positionSec, 0, MAX_AMOUNT) && within(media.durationSec, 0, MAX_AMOUNT) && within(media.volume, 0, 1),
    timer: within(pomodoro.leftSec, 0, MAX_BLOCK_MIN * 60) && typeof pomodoro.running === "boolean" && isText(pomodoro.endsAt),
    current: Number.isInteger(pomodoro.current) && within(pomodoro.current, 0, Math.max(0, pomodoro.blocks.length - 1)),
    finished: pomodoro.finished === undefined || pomodoro.blocks[pomodoro.finished] !== undefined,
    blocks: pomodoro.blocks.every((one) => ["work", "break"].includes(one.kind) && within(one.minutes, MIN_BLOCK_MIN, MAX_BLOCK_MIN)),
    stats: isText(stats.pc) && within(stats.cpuLoad, 0, 100) && Number.isInteger(stats.cpuThreads) && loads(stats.cpuHistory) && loads(stats.ramHistory),
    ram: within(stats.ramUsedGb, 0, MAX_AMOUNT) && within(stats.ramTotalGb, 0, MAX_AMOUNT),
    gpus: stats.gpus.every(
      (gpu) => isText(gpu.name) && within(gpu.load, 0, 100) && loads(gpu.history) && optional(gpu.tempC, 150) &&
        [gpu.usedGb, gpu.totalGb, gpu.watts].every((one) => within(one, 0, MAX_AMOUNT)),
    ),
    engines: stats.engines.every(
      (one) => isText(one.name) && typeof one.running === "boolean" && optional(one.tokensPerSec, MAX_AMOUNT) && (one.model === undefined || isText(one.model)),
    ),
    deck: isText(deck.greeting) && deck.recent.every(isText) && deck.tiles.every(tileOk),
    pages: deck.pages.every((page) => isText(page.name) && page.tiles.every(tileOk)),
    page: Number.isInteger(deck.page) && within(deck.page, 0, Math.max(0, deck.pages.length - 1)),
  };
  return Object.keys(checks).filter((name) => !checks[name]);
}

describe("normalise", () => {
  it("leaves valid data exactly as it is", () => {
    expect(normalise(SAMPLE)).toStrictEqual(SAMPLE);
    const ended = { ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, finished: 1 } };
    expect(normalise(ended)).toStrictEqual(ended);
  });

  it.each(ODD)("makes valid data out of nothing but %s", (_name, value) => {
    const data = normalise(value === MISSING ? {} : value);
    expect(faults(data)).toEqual([]);
    expect(data.pcOn).toBe(false);
    expect(() => moodOf(data)).not.toThrow();
  });

  const paths = pathsOf({ ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, finished: 0 } });
  it.each(ODD)("makes valid data when any one field is %s", (_name, value) => {
    expect(paths.length).toBeGreaterThan(200);
    for (const path of paths) {
      const data = normalise(withField({ ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, finished: 0 } }, path, value));
      expect([path.join("."), faults(data)]).toEqual([path.join("."), []]);
      expect(() => moodOf(data)).not.toThrow();
    }
  });

  const field = (path: string, value: unknown) => normalise(withField(SAMPLE, path.split("."), value));

  it("clamps numbers to their ranges, and leaves out a reading that is not known", () => {
    expect(field("media.volume", 40).media.volume).toBe(1);
    expect(field("stats.cpuLoad", -3).stats.cpuLoad).toBe(0);
    expect(field("stats.gpus.0.load", 400).stats.gpus[0]!.load).toBe(100);
    for (const odd of [NaN, null, "71", -4]) expect(field("stats.gpus.0.tempC", odd).stats.gpus[0]).not.toHaveProperty("tempC");
    for (const odd of [NaN, null, -1]) expect(field("stats.engines.0.tokensPerSec", odd).stats.engines[0]).not.toHaveProperty("tokensPerSec");
    expect(field("stats.cpuHistory", [5, NaN, null, 300, -1]).stats.cpuHistory).toEqual([5, 100, 0]);
    expect(field("pomodoro.current", 99).pomodoro.current).toBe(2);
    expect(field("pomodoro.finished", 99).pomodoro).not.toHaveProperty("finished");
    expect(field("deck.page", 99).deck.page).toBe(2);
  });

  it("keeps a block's own length, inside the limits", () => {
    const minutes = [52, 1, 999, NaN].map((one) => field("pomodoro.blocks.0.minutes", one).pomodoro.blocks[0]!.minutes);
    expect(minutes).toEqual([52, 5, 180, 25]);
  });

  it("keeps a sane number of things, the newest readings, and no endless text", () => {
    const many = Array.from({ length: 1000 }, (_, i) => i % 100);
    expect(field("deck.tiles", many).deck.tiles).toHaveLength(MAX_ITEMS);
    expect(field("stats.gpus", many).stats.gpus).toHaveLength(MAX_ITEMS);
    expect(field("stats.cpuHistory", many).stats.cpuHistory).toEqual(many.slice(-MAX_HISTORY));
    expect(field("media.title", "x".repeat(1e5)).media.title).toHaveLength(MAX_TEXT);
  });

  it("never lets a tile lose its hold to an odd value", () => {
    for (const odd of ["yes", 1, 0, {}]) expect(field("deck.tiles.7.hold", odd).deck.tiles[7]!.hold).toBe(true);
    expect(field("deck.tiles.7.hold", false).deck.tiles[7]).not.toHaveProperty("hold");
  });

  it("knows an icon by name only", () => {
    for (const odd of ["nope", "toString", 4, null]) expect(field("deck.tiles.0.icon", odd).deck.tiles[0]!.icon).toBe("pc");
  });

  it("takes the open page's tiles when the deck lists none of its own", () => {
    expect(normalise({ deck: { pages: SAMPLE.deck.pages, page: 1 } }).deck.tiles).toEqual(SAMPLE.deck.pages[1]!.tiles);
  });

  it("takes the PC to be on when it sends something and does not say", () => {
    expect(field("pcOn", undefined).pcOn).toBe(true);
    expect(field("pcOn", false).pcOn).toBe(false);
  });
});
