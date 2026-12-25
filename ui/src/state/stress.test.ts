import { describe, expect, it, vi } from "vitest";
import { SAMPLE } from "../data/sample";
import { clockTime, wallClock } from "../data/clock";
import { moodOf } from "../mascots/mood";
import { play, startPlayback, type Playback } from "./playback";
import type { Event } from "./standin";
import { faults } from "./valid";

const NOW = { epochMs: Date.UTC(2026, 11, 23, 14, 32, 18), utcOffsetMin: 0 };
const start = (query: string) => startPlayback(SAMPLE, new URLSearchParams(query), NOW);
const ticks = (from: Playback, count: number, each?: (before: Playback, after: Playback) => void): Playback => {
  let state = from;
  for (let i = 1; i <= count; i++) {
    const next = play(state, { type: "tick", seconds: 1, clock: { ...NOW, epochMs: NOW.epochMs + i * 1000 } });
    each?.(state, next);
    state = next;
  }
  return state;
};

describe("the stress scene", () => {
  it("changes every reading on every tick, for hours, and all of it stays valid", () => {
    ticks(start("scene=stress"), 6000, (before, after) => {
      const read = ({ data: { stats, media, pomodoro, deck } }: Playback) => ({
        cpu: stats.cpuLoad, ram: stats.ramUsedGb, rate: stats.engines[0]!.tokensPerSec, position: media.positionSec, left: pomodoro.leftSec,
        load0: stats.gpus[0]!.load, load1: stats.gpus[1]!.load, temp0: stats.gpus[0]!.tempC, temp1: stats.gpus[1]!.tempC,
        watts0: stats.gpus[0]!.watts, watts1: stats.gpus[1]!.watts, used0: stats.gpus[0]!.usedGb, used1: stats.gpus[1]!.usedGb,
        tiles: deck.tiles.map((tile) => tile.status).join(),
      });
      const [was, is] = [read(before), read(after)];
      expect(Object.keys(is).filter((name) => is[name as keyof typeof is] === was[name as keyof typeof was])).toEqual([]);
    });
    const end = ticks(start("scene=stress"), 6000);
    expect(faults(end.data)).toEqual([]);
    expect(end.data.stats.cpuHistory).toHaveLength(SAMPLE.stats.cpuHistory.length);
    expect(end.data.stats.cpuHistory.at(-1)).toBe(end.data.stats.cpuLoad);
    expect(Math.abs(end.data.stats.gpus[0]!.usedGb! - 21.4)).toBeLessThan(0.2);
    expect(Object.keys(end.runs)).toEqual([]);
  });

  it("goes from phase to phase with no notice, and never gets hot", () => {
    const seen = new Set<string>();
    ticks(start("scene=stress"), 8000, (_before, { data }) => {
      seen.add(`${data.pomodoro.phase} ${data.pomodoro.round}`);
      expect(data.pomodoro.state === "running" && data.pomodoro.turned === undefined).toBe(true);
      expect(moodOf(data)).toBe("typing");
    });
    expect([...seen]).toEqual(["work 1", "break 1", "work 2", "break 2", "work 3"]);
  });

  it("goes through every tile that needs no hold, and leaves the others and the person's own alone", () => {
    const ran = new Set<string>();
    ticks(start("scene=stress"), 60, (_before, { data }) => {
      const busy = data.deck.tiles.filter((tile) => tile.status === "running").map((tile) => tile.id);
      expect(busy.length).toBeLessThanOrEqual(1);
      busy.forEach((id) => ran.add(id));
    });
    expect([...ran].sort()).toEqual(SAMPLE.deck.tiles.filter((tile) => !tile.hold).map((tile) => tile.id).sort());
    const mine = play(start("scene=stress"), { type: "runTile", id: "lock" });
    expect(ticks(mine, 1).data.deck.tiles.find((tile) => tile.id === "lock")!.status).toBe("ok");
  });

  it("goes on when another page is opened, and leaves no tile running on the first", () => {
    const away = play(ticks(start("scene=stress"), 5), { type: "showDeckPage", index: 1 });
    const { pages, tiles } = ticks(away, 4).data.deck;
    expect(pages[0]!.tiles.filter((tile) => tile.status)).toEqual([]);
    expect(tiles.filter((tile) => tile.status)).toHaveLength(1);
  });

  it("can go faster", () => {
    expect(start("scene=stress&speed=5").speed).toBe(5);
  });
});

/** Everything a person and the clock can do, one after another. */
const EVENTS: Event[] = [
  { type: "tick", seconds: 1, clock: NOW }, { type: "togglePlay" }, { type: "seekBy", seconds: 30 }, { type: "nextTrack" }, { type: "previousTrack" },
  { type: "volumeBy", share: 0.05 }, { type: "togglePomodoro", clock: NOW }, { type: "askStop" }, { type: "cancelStop" },
  { type: "togglePomodoro", clock: NOW }, { type: "runTile", id: "terminal" }, { type: "tick", seconds: 0.7, clock: NOW }, { type: "runHeldTile", id: "sleep" },
  { type: "showDeckPage", index: 1 }, { type: "tick", seconds: 4000, clock: NOW }, { type: "dismissTurn" }, { type: "skipPhase", clock: NOW }, { type: "confirmStop" }, { type: "dismissSummary" },
  { type: "adjustLength", which: "work", deltaMin: 5 }, { type: "adjustLength", which: "break", deltaMin: -1 }, { type: "usePreset", id: "short" }, { type: "startSession", clock: NOW }, { type: "tick", seconds: 9, clock: NOW },
];

describe("the stand-in is honest", () => {
  it.each(["", "scene=story&speed=4", "scene=stress&speed=4", "scene=many&live=1", "fail=terminal"])("does the same thing twice, and asks no clock: %s", (query) => {
    // A clock or a dice throw anywhere in here would fail this.
    const clock = vi.spyOn(Date, "now").mockImplementation(() => { throw new Error("asked the clock"); });
    const dice = vi.spyOn(Math, "random").mockImplementation(() => { throw new Error("threw dice"); });
    try {
      const run = () => [...EVENTS, ...EVENTS, ...EVENTS].reduce<Playback[]>((all, event) => [...all, play(all.at(-1)!, event)], [start(query)]);
      const first = run();
      const kept = structuredClone(first);
      expect(run()).toStrictEqual(first);
      // And the second run changed nothing in the states of the first.
      expect(first).toStrictEqual(kept);
    } finally {
      clock.mockRestore();
      dice.mockRestore();
    }
  });

  it("reads the time nowhere but in the two hooks", () => {
    const sources = import.meta.glob<string>(["./*.ts", "!./*.test.ts"], { query: "?raw", import: "default", eager: true });
    const asks = Object.entries(sources).filter(([, text]) => /Date\.now\(|new Date\(\)|performance\.now|Math\.random/.test(text)).map(([path]) => path);
    expect(asks).toEqual(["./useCore.ts", "./useStandIn.ts"]);
  });

  it("writes the end time as every other clock in the UI is written", () => {
    for (let hour = 0; hour < 24; hour++) {
      const now = { epochMs: Date.UTC(2026, 11, 23, hour, 7), utcOffsetMin: 0 };
      const { endsAt } = startPlayback(SAMPLE, new URLSearchParams("left=60"), now).data.pomodoro;
      expect(endsAt).toBe(clockTime(wallClock(now, 60_000)));
      expect(endsAt).toMatch(/^(1[0-2]|[1-9]):08 [AP]M$/);
    }
  });
});
