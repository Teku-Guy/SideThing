import { describe, expect, it } from "vitest";
import { tilesToShow } from "../data/deck";
import { bigTime } from "../data/pomodoro";
import { SAMPLE } from "../data/sample";
import { percent } from "../data/stats";
import { moodOf } from "../mascots/mood";
import { randoms } from "./drift";
import { MAX_HISTORY, MAX_ITEMS, MAX_TEXT, normalise } from "./normalise";
import { SCENES } from "./scenes";
import { askStop, phaseOver, setupTimer, stopTimer, toggleTimer } from "./timer";
import { faults, isValidSampleData } from "./valid";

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

describe("normalise", () => {
  it("leaves valid data exactly as it is", () => {
    expect(normalise(SAMPLE)).toStrictEqual(SAMPLE);
    const ended = { ...SAMPLE, pomodoro: phaseOver(SAMPLE.pomodoro) };
    expect(normalise(ended)).toStrictEqual(ended);
    for (const timer of [setupTimer(SAMPLE.pomodoro), toggleTimer(SAMPLE.pomodoro), askStop(SAMPLE.pomodoro), stopTimer(SAMPLE.pomodoro)]) {
      const data = { ...SAMPLE, pomodoro: { ...timer, endsAt: "" } };
      expect(normalise(data)).toStrictEqual(data);
    }
  });

  it.each(ODD)("makes valid data out of nothing but %s", (_name, value) => {
    const data = normalise(value === MISSING ? {} : value);
    expect(faults(data)).toEqual([]);
    expect(data.pcOn).toBe(false);
    expect(() => moodOf(data)).not.toThrow();
  });

  const paths = [SAMPLE.pomodoro, askStop(phaseOver(SAMPLE.pomodoro)), stopTimer(SAMPLE.pomodoro)].flatMap((pomodoro) => pathsOf({ ...SAMPLE, pomodoro }).map((path) => ({ path, pomodoro })));
  it.each(ODD)("makes valid data when any one field is %s", (_name, value) => {
    expect(paths.length).toBeGreaterThan(200);
    for (const { path, pomodoro } of paths) {
      const data = normalise(withField({ ...SAMPLE, pomodoro }, path, value));
      expect([path.join("."), faults(data)]).toEqual([path.join("."), []]);
      expect(() => moodOf(data)).not.toThrow();
    }
  });

  const field = (path: string, value: unknown) => normalise(withField(SAMPLE, path.split("."), value));

  it("clamps numbers to their ranges, and leaves out a reading that is not known", () => {
    expect(field("media.volume", 40).media.volume).toBe(1);
    expect(field("stats.gpus.0.load", 400).stats.gpus[0]!.load).toBe(100);
    for (const odd of [NaN, null, "71", -4]) expect(field("stats.gpus.0.tempC", odd).stats.gpus[0]).not.toHaveProperty("tempC");
    for (const odd of [NaN, null, -1]) expect(field("stats.engines.0.tokensPerSec", odd).stats.engines[0]).not.toHaveProperty("tokensPerSec");
    expect(field("stats.cpuHistory", [5, NaN, null, 300, -1]).stats.cpuHistory).toEqual([5, 100]);
    expect(field("pomodoro.round", 2.7).pomodoro.round).toBe(2);
    expect(field("pomodoro.round", -3).pomodoro.round).toBe(1);
    expect(field("deck.page", 99).deck.page).toBe(2);
  });

  it("says that a reading is not known, and never makes it a 0", () => {
    for (const odd of [MISSING, NaN, null, "23", -3, Infinity]) {
      const names = ["cpuLoad", "cpuThreads", "ramUsedGb", "ramTotalGb"] as const;
      for (const name of names) expect(field(`stats.${name}`, odd).stats[name]).toBeUndefined();
      for (const name of ["load", "usedGb", "totalGb", "watts"] as const) expect(field(`stats.gpus.0.${name}`, odd).stats.gpus[0]![name]).toBeUndefined();
    }
    expect(field("stats.cpuLoad", 0).stats.cpuLoad).toBe(0);
    expect(percent(normalise({}).stats.cpuLoad)).toBe("–");
  });

  it("keeps a phase's own length, inside the limits", () => {
    const minutes = [52, 1, 999, NaN, 5000].map((one) => field("pomodoro.workMin", one).pomodoro.workMin);
    expect(minutes).toEqual([52, 1, 999, 0, 1440]);
  });

  it("has a timer that can be started when nothing is known of it", () => {
    for (const odd of [undefined, null, 7, {}, { state: "asleep" }, { state: "summary" }]) {
      expect(normalise({ ...SAMPLE, pomodoro: odd }).pomodoro).toEqual(setupTimer({ workMin: 25, breakMin: 5 }));
    }
  });

  it("drops a notice that does not fit the state", () => {
    const paused = { ...phaseOver(SAMPLE.pomodoro), state: "paused" };
    expect(normalise({ ...SAMPLE, pomodoro: paused }).pomodoro).not.toHaveProperty("turned");
    expect(field("pomodoro.turned", { to: "break", round: 1 }).pomodoro).not.toHaveProperty("turned");
    expect(normalise({ ...SAMPLE, pomodoro: { ...setupTimer(SAMPLE.pomodoro), confirmStop: true } }).pomodoro).not.toHaveProperty("confirmStop");
  });

  it("keeps a time left of four hours and of a day", () => {
    for (const [hours, text] of [[4, "4:00"], [24, "24:00"]] as const) {
      const { leftSec } = field("pomodoro.leftSec", hours * 3600).pomodoro;
      expect([leftSec, bigTime(leftSec).text]).toEqual([hours * 3600, text]);
    }
  });

  it("tells a volume that is not known from silence", () => {
    for (const odd of [MISSING, NaN, null, "60"]) expect(field("media.volume", odd).media).toMatchObject({ volume: 0, volumeKnown: false });
    expect(field("media.volume", 0).media).not.toHaveProperty("volumeKnown");
    expect(normalise({ media: { volume: 0.4, volumeKnown: false } }).media).toMatchObject({ volume: 0, volumeKnown: false });
  });

  it("keeps what is said about the link, unless it makes no sense", () => {
    const link = (over: object) => {
      const { link, linkReason, staleSec } = normalise({ ...SAMPLE, ...over });
      return [link, linkReason, staleSec];
    };
    expect(link({})).toEqual([undefined, undefined, undefined]);
    expect(link({ pcOn: false, link: "attention", linkReason: "not_paired", staleSec: 12.9 })).toEqual(["attention", "not_paired", 12]);
    expect(link({ pcOn: false, link: "unreachable", linkReason: "not_paired" })).toEqual(["unreachable", undefined, undefined]);
    expect(link({ pcOn: false, link: "attention", linkReason: "toString" })).toEqual(["attention", undefined, undefined]);
    // A link that disagrees with `pcOn`, or is none.
    for (const odd of [{ pcOn: true, link: "off" }, { pcOn: false, link: "ok" }, { link: "constructor" }, { staleSec: -1 }]) expect(link(odd)).toEqual([undefined, undefined, undefined]);
  });

  it("keeps the time of day only when it is a moment and a zone, and never makes one up", () => {
    const clock = (value: unknown) => normalise({ ...SAMPLE, clock: value }).clock;
    const said = { epochMs: Date.UTC(2026, 11, 23, 14, 32), utcOffsetMin: -480 };
    expect(clock(said)).toEqual(said);
    expect(normalise(SAMPLE)).not.toHaveProperty("clock");
    for (const odd of [null, 5, "2:32 PM", {}, { epochMs: said.epochMs }, { utcOffsetMin: 60 }, { ...said, epochMs: Number.NaN }, { ...said, epochMs: -5 }, { ...said, utcOffsetMin: 2000 }, { ...said, utcOffsetMin: "60" }]) {
      expect(normalise({ ...SAMPLE, clock: odd })).not.toHaveProperty("clock");
    }
  });

  it("keeps a sane number of things, the newest readings, and no endless text", () => {
    const many = Array.from({ length: 1000 }, (_, i) => i % 100);
    expect(normalise({ deck: { pages: many.map(() => ({ name: "A", tiles: many })) } }).deck.pages).toHaveLength(MAX_ITEMS);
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

  it("cuts a page too long for the screen into several, so that every tile can be reached", () => {
    const tiles = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `t${i}`, label: `Tile ${i}`, icon: "mic" }));
    const { pages, page, tiles: open } = normalise({ deck: { pages: [{ name: "Everyday", tiles: tiles(20) }, { name: "", tiles: tiles(9) }, { name: "Last", tiles: tiles(8) }], page: 0 } }).deck;
    expect(pages.map((one) => [one.name, one.tiles.length])).toEqual([["Everyday", 8], ["Everyday 2", 8], ["Everyday 3", 4], ["", 8], ["", 1], ["Last", 8]]);
    expect(pages.slice(0, 3).flatMap((one) => one.tiles.map((tile) => tile.id))).toEqual(tiles(20).map((tile) => tile.id));
    expect([page, open]).toEqual([0, pages[0]!.tiles]);
    // The page that was open stays open, behind the new ones.
    const later = normalise({ deck: { pages: [{ name: "A", tiles: tiles(20) }, { name: "B", tiles: tiles(3) }], page: 1 } }).deck;
    expect([later.page, later.pages[later.page]!.name, later.tiles.length]).toEqual([3, "B", 3]);
    // Tiles on no page at all get pages.
    const loose = normalise({ deck: { tiles: tiles(10) } }).deck;
    expect([loose.pages.map((one) => one.tiles.length), loose.tiles.length]).toEqual([[8, 2], 8]);
    expect(tilesToShow(loose).more).toBe(0);
  });

  it("takes the PC to be on when it sends something and does not say", () => {
    expect(field("pcOn", undefined).pcOn).toBe(true);
    expect(field("pcOn", false).pcOn).toBe(false);
  });
});

/** The same mess for the same seed: a valid start with fields replaced, taken out, swapped or nested in odd ways. */
function mangled(seed: number): unknown {
  const random = randoms(seed);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
  const junk = (depth = 0): unknown => {
    const kind = Math.floor(random() * (depth > 3 ? 6 : 9));
    if (kind === 0) return pick(ODD)[1];
    if (kind === 1) return (random() - 0.5) * 10 ** Math.floor(random() * 300);
    if (kind === 2) return pick(["work", "break", "running", "ok", "failed", "mic", "__proto__", "\u0000", "\ud800", "é".repeat(700)]);
    if (kind === 3) return random() < 0.5;
    if (kind === 4) return pick([null, undefined, -0, NaN, -Infinity, 10n, Symbol("odd"), new Date(NaN), new Map([[1, 2]])]);
    if (kind === 5) return new Array(Math.floor(random() * 100));
    if (kind === 6) return Array.from({ length: Math.floor(random() * (depth === 0 ? 90 : 5)) }, () => junk(depth + 1));
    return Object.fromEntries(Array.from({ length: Math.floor(random() * 6) }, () => [String(pick(NAMES)), junk(depth + 1)]));
  };
  if (random() < 0.1) return junk();
  let data: unknown = pick(Object.values(SCENES))(SAMPLE);
  for (let i = Math.ceil(random() * 12); i > 0; i--) {
    const paths = pathsOf(data);
    if (paths.length === 0) return data;
    data = withOdd(data, pick(paths), random() < 0.2 ? MISSING : junk());
  }
  return data;
}
const NAMES = [...new Set(pathsOf(SAMPLE).map((path) => path.at(-1)!))];

/** As `withField`, but without a structured clone, which refuses functions and symbols. */
function withOdd(data: unknown, path: Path, value: unknown): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return value;
  const copy: Record<string | number, unknown> = Array.isArray(data) ? ([...data] as never) : { ...(data as object) };
  if (rest.length === 0 && value === MISSING) delete copy[key];
  else copy[key] = withOdd(copy[key], rest, value);
  return copy;
}

describe("isValidSampleData", () => {
  it("takes the sample and every scene, and refuses what no screen could draw", () => {
    for (const scene of Object.values(SCENES)) expect(faults(scene(SAMPLE))).toEqual([]);
    for (const odd of [null, undefined, 4, [], {}, { ...SAMPLE, stats: null }, { ...SAMPLE, deck: { ...SAMPLE.deck, tiles: undefined } }]) {
      expect(isValidSampleData(odd)).toBe(false);
    }
  });
  it("names what is wrong", () => {
    const wrong = (path: string, value: unknown) => faults(withField(SAMPLE, path.split("."), value) as typeof SAMPLE);
    expect(wrong("media.volume", 2)).toEqual(["mediaNumbers"]);
    expect(wrong("stats.gpus.1.load", NaN)).toEqual(["gpus"]);
    expect(wrong("stats.gpus.1", null)).toEqual(["gpus"]);
    expect(wrong("deck.page", 3)).toEqual(["page"]);
    expect(wrong("pomodoro.turned", { to: "break", round: 1 })).toEqual(["turned"]);
    expect(wrong("stats.cpuHistory", new Array(3))).toEqual(["cpu"]);
    expect(wrong("clock", { epochMs: 5 })).toEqual(["clock"]);
    expect(wrong("clock", { epochMs: Date.UTC(2026, 0, 1), utcOffsetMin: 60 })).toEqual([]);
  });
});

it("makes valid data out of 500 random messes, and changes it no further", () => {
  let broken = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const input = mangled(seed);
    if (!isValidSampleData(input)) broken++;
    const data = normalise(input);
    expect([seed, faults(data)]).toEqual([seed, []]);
    expect(normalise(data)).toStrictEqual(data);
  }
  // Most of them really were a mess, or this would prove nothing.
  expect(broken).toBeGreaterThan(400);
});
