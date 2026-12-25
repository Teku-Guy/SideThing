import { describe, expect, it } from "vitest";
import { SAMPLE, wander } from "../data/sample";
import type { ClockReading } from "../data/types";
import { moodOf } from "../mascots/mood";
import { sayAbout } from "../mascots/says";
import { normalise } from "./normalise";
import { ANSWER_SEC, ANSWER_SHOWN_SEC, isWaiting, play, startPlayback, type Playback } from "./playback";
import { faults } from "./valid";
import { STORY_SEC } from "./scenes";
import { reduce } from "./standin";

const start = (query: string) => startPlayback(SAMPLE, new URLSearchParams(query));
const tick = { type: "tick", seconds: 1 } as const;

describe("starting from the address", () => {
  it("is the plain sample by default, and for a scene that does not exist", () => {
    expect(start("").data).toBe(SAMPLE);
    expect(start("scene=nope&speed=4").data).toBe(SAMPLE);
    expect(start("scene=nope&speed=4").speed).toBe(1);
  });

  it("puts left, pc and empty on top of a scene", () => {
    const data = start("scene=music&left=5&pc=off&empty=all").data;
    expect(data.pomodoro.leftSec).toBe(5);
    expect(data.pcOn).toBe(false);
    expect(data.media).toMatchObject({ title: "", playing: false });
    expect(data.deck.tiles).toEqual([]);
    expect(data.stats.engines[0]!.tokensPerSec).toBe(0);
    expect(start("moment=off").data.pcOn).toBe(false);
    expect(start("left=-1").data).toBe(SAMPLE);
  });

  it("keeps the speed sensible", () => {
    expect(start("scene=story&speed=4").speed).toBe(4);
    expect(start("scene=story&speed=9999").speed).toBe(20);
    for (const speed of ["0", "-2", "x", "Infinity"]) expect(start(`scene=story&speed=${speed}`).speed).toBe(1);
  });
});

describe("the timer from the address", () => {
  const lengths = { workMin: 30, breakMin: 7 };
  // A frozen page hands in neither the time of day nor the person's lengths.
  const timer = (query: string, now?: ClockReading) => startPlayback(SAMPLE, new URLSearchParams(query), now, now && lengths).data.pomodoro;
  const NOW = { epochMs: Date.UTC(2026, 11, 23, 9, 0), utcOffsetMin: 0 };

  it("begins without a session at the person's own lengths, but not on a frozen page or in a scene", () => {
    expect(timer("", NOW)).toMatchObject({ state: "setup", workMin: 30, breakMin: 7, leftSec: 1800 });
    expect(timer("")).toEqual(SAMPLE.pomodoro);
    for (const query of ["scene=music", "left=60", "moment=frame", "scene=stress"]) expect(timer(query, NOW).state).toBe("running");
    expect(timer("scene=quiet", NOW)).toMatchObject({ state: "setup", workMin: 50 });
    // The lengths are the person's own also when nobody knows the time of day.
    expect(startPlayback(SAMPLE, new URLSearchParams(""), undefined, lengths).data.pomodoro).toMatchObject({ state: "setup", workMin: 30, breakMin: 7 });
  });

  it("takes any state, round and lengths", () => {
    expect(timer("pomo=setup")).toMatchObject({ state: "setup", workMin: 50, leftSec: 3000 });
    // As the sample, which is a quarter into its work.
    expect(timer("pomo=work")).toEqual({ ...SAMPLE.pomodoro, endsAt: "3:10 PM" });
    expect(timer("pomo=work&round=3")).toMatchObject({ round: 3, roundsDone: 2, focusedSec: 2 * 3000 + 738 });
    expect(timer("pomo=break&round=2")).toMatchObject({ state: "running", phase: "break", round: 2, roundsDone: 2, leftSec: 452, endsAt: "2:39 PM" });
    expect(timer("pomo=paused")).toMatchObject({ state: "paused", leftSec: 2262, endsAt: "" });
    expect(timer("pomo=paused&phase=break&round=2")).toMatchObject({ state: "paused", phase: "break", round: 2, roundsDone: 2, leftSec: 452, endsAt: "" });
    expect(timer("pomo=work&phase=break").phase).toBe("work");
    expect(timer("pomo=summary&round=4&work=25")).toMatchObject({ state: "summary", summary: { rounds: 4, focusedSec: 6000 } });
    expect(timer("pomo=setup&work=180&break=60")).toMatchObject({ workMin: 180, breakMin: 60 });
    expect(timer("pomo=work&left=5").leftSec).toBe(5);
    expect(timer("moment=done")).toMatchObject({ phase: "break", leftSec: 599 });
    expect(timer("moment=done&pomo=work&round=4")).toMatchObject({ phase: "work", round: 4, leftSec: 2999 });
    expect(timer("pomo=nope&round=x&work=-3")).toEqual(SAMPLE.pomodoro);
  });

  it("is always valid", () => {
    for (const pomo of ["setup", "work", "break", "paused", "summary"]) for (const more of ["", "&phase=break", "&round=99999", "&work=1&break=9999&left=3"]) {
      const { data } = startPlayback(SAMPLE, new URLSearchParams(`pomo=${pomo}${more}`));
      expect([pomo, more, faults(data)]).toEqual([pomo, more, []]);
    }
  });
});

describe("playing", () => {
  it("only ticks the clock without a story or live stats", () => {
    const after = play(start(""), tick);
    expect(after.data).toEqual(reduce(SAMPLE, tick));
    expect(after.data.stats).toBe(SAMPLE.stats);
  });

  it("moves the stats with live=1, and keeps the scene's mood", () => {
    let state = start("scene=music&live=1");
    const before = state.data.stats;
    for (let i = 0; i < 300; i++) state = play(state, tick);
    expect(state.data.stats).not.toEqual(before);
    expect(moodOf(state.data)).toBe("music");
  });

  it("plays the whole story with the stats moving, and then again with other tracks", () => {
    const loop = (from: ReturnType<typeof start>, ticks: number) => {
      const moods = [moodOf(from.data)];
      const lines: string[] = [];
      let state = from;
      for (let i = 0; i < ticks; i++) {
        const next = play(state, { type: "tick", seconds: 1 / state.speed });
        const line = sayAbout(state.data, next.data);
        if (line) lines.push(line);
        if (moodOf(next.data) !== moods.at(-1)) moods.push(moodOf(next.data));
        state = next;
      }
      return { state, moods, lines };
    };
    const first = loop(start("scene=story&speed=4"), STORY_SEC);
    expect(first.moods).toEqual(["nap", "idle", "music", "typing", "music", "hot", "music", "cheer", "music", "nap"]);
    expect(first.lines).toEqual(["Let's focus", "♪ Paper Lanterns", "♪ Low Tide Radio", "Basalt is on it", "Basalt is done", "Running hot", "Cooled down", "5 minutes left", "Nice work!", "Desktop went to sleep", "Desktop is back"]);
    const second = loop(first.state, STORY_SEC);
    expect(second.moods).toEqual(first.moods);
    expect(second.lines).toEqual(["Let's focus", "♪ Night Drive", "♪ Paper Lanterns", ...first.lines.slice(3)]);
  });

  it("still answers the controls during the story", () => {
    const state = start("scene=story");
    expect(play(state, { type: "togglePlay" }).data.media.playing).toBe(true);
    expect(play(state, { type: "showDeckPage", index: 0 })).toBe(state);
  });
});

describe("running a tile", () => {
  const wait = (state: Playback, seconds: number) => play(state, { type: "tick", seconds });
  const run = (state: Playback, id: string) => play(state, { type: "runTile", id });
  const tile = (state: Playback, id: string) => state.data.deck.tiles.find((one) => one.id === id)!;
  const idle = SAMPLE.deck.tiles.find((one) => one.id === "terminal");

  it("shows that it runs, then the answer, then nothing", () => {
    const running = run(start(""), "terminal");
    expect(tile(running, "terminal").status).toBe("running");
    expect(isWaiting(running)).toBe(true);
    expect(tile(wait(running, ANSWER_SEC / 2), "terminal").status).toBe("running");
    const done = wait(running, ANSWER_SEC);
    expect(tile(done, "terminal")).toMatchObject({ status: "ok", result: "Done" });
    expect(isWaiting(done)).toBe(false);
    expect(tile(wait(done, ANSWER_SHOWN_SEC - 0.1), "terminal").status).toBe("ok");
    const after = wait(done, ANSWER_SHOWN_SEC);
    expect(tile(after, "terminal")).toStrictEqual(idle);
    expect(after.runs).toEqual({});
  });

  it("starts over when it is run again, while it runs or after", () => {
    const again = run(wait(run(start(""), "terminal"), 0.5), "terminal");
    expect(tile(wait(again, 0.5), "terminal").status).toBe("running");
    const second = run(wait(again, 1), "terminal");
    expect(tile(second, "terminal")).toStrictEqual({ ...idle, status: "running" });
    expect(tile(wait(second, 1), "terminal").status).toBe("ok");
  });

  it("fails with a message for the tile in the address, and only that one", () => {
    const both = wait(run(run(start("fail=terminal"), "terminal"), "lock"), 1);
    expect(tile(both, "terminal")).toStrictEqual({ ...idle, status: "failed", message: "The PC did not answer" });
    expect(tile(both, "lock").status).toBe("ok");
    expect(tile(wait(both, ANSWER_SHOWN_SEC), "terminal")).toStrictEqual(idle);
  });

  it("goes on while another page is open", () => {
    const away = play(run(start(""), "terminal"), { type: "showDeckPage", index: 1 });
    expect(isWaiting(away)).toBe(true);
    const back = play(wait(away, 1), { type: "showDeckPage", index: 0 });
    expect(tile(back, "terminal").status).toBe("ok");
  });

  it("does not hurry in a fast story", () => {
    const running = run(start("scene=story&speed=20"), "terminal");
    expect(tile(wait(running, 0.1), "terminal").status).toBe("running");
  });

  it("clears the result the sample starts with, too", () => {
    expect(tile(start(""), "record").result).toBe("Done");
    expect(tile(wait(start(""), ANSWER_SHOWN_SEC), "record")).toStrictEqual({ id: "record", label: "Record", icon: "rec" });
  });
});

describe("the end time", () => {
  const NOW = { epochMs: Date.UTC(2026, 11, 23, 14, 32, 18), utcOffsetMin: 0 };
  const later = (ms: number) => ({ ...NOW, epochMs: NOW.epochMs + ms });
  const at = (query: string, now?: ClockReading) => startPlayback(SAMPLE, new URLSearchParams(query), now);

  it("is worked out from the start, except on a frozen page", () => {
    expect(at("").data.pomodoro.endsAt).toBe("3:10 PM");
    expect(at("", NOW).data.pomodoro.endsAt).toBe("3:10 PM");
    expect(at("left=600", NOW).data.pomodoro.endsAt).toBe("2:42 PM");
    expect(at("scene=quiet", NOW).data.pomodoro.endsAt).toBe("");
  });

  it("is worked out again when a phase begins by itself", () => {
    const begun = play(at("left=5", NOW), { type: "tick", seconds: 6, clock: later(6000) });
    expect(begun.data.pomodoro).toMatchObject({ phase: "break", leftSec: 599, endsAt: "2:42 PM" });
  });

  it("follows the story", () => {
    const started = play(at("scene=story", NOW), { type: "tick", seconds: 6, clock: later(3_600_000) });
    expect(started.data.pomodoro).toMatchObject({ state: "running", endsAt: "4:22 PM" });
  });
});

it("a frozen page gets the sample as it always was, with only the new fields added", () => {
  const data = normalise(startPlayback(SAMPLE, new URLSearchParams("freeze=1")).data);
  expect(data).toStrictEqual(SAMPLE);
  const { pages, ...deck } = data.deck;
  expect({ ...data, deck: { ...deck, pages: pages.map((page) => page.name) } }).toStrictEqual({
    pcOn: true,
    media: { title: "Night Drive", artist: "Lumen Fields", device: "Desktop", app: "Spotify", positionSec: 108, durationSec: 252, playing: true, volume: 0.6, output: "Desktop speakers" },
    pomodoro: {
      workMin: 50,
      breakMin: 10,
      state: "running",
      phase: "work",
      round: 1,
      leftSec: 2262,
      roundsDone: 0,
      focusedSec: 738,
      ranSec: 738,
      endsAt: "3:10 PM",
    },
    stats: {
      pc: "Desktop",
      cpuLoad: 23,
      cpuThreads: 16,
      cpuHistory: wander(23, 0.9),
      ramUsedGb: 21.2,
      ramTotalGb: 32,
      ramHistory: wander(66, 0.4),
      gpus: [
        { name: "GPU 0", history: wander(87, 1.3), load: 87, usedGb: 21.4, totalGb: 24, watts: 312, tempC: 71 },
        { name: "GPU 1", history: wander(12, 0.6), load: 12, usedGb: 2.1, totalGb: 16, watts: 38, tempC: 44 },
      ],
      engines: [
        { name: "Basalt", running: true, tokensPerSec: 42.6, model: "coder-q4" },
        { name: "llama.cpp", running: false },
      ],
    },
    deck: {
      greeting: "Good afternoon",
      pages: ["Everyday", "Models", "Streaming"],
      page: 0,
      tiles: [
        { id: "mute", label: "Mute Discord", icon: "mic" },
        // `status` is the one new field on a tile of the sample.
        { id: "record", label: "Record", icon: "rec", status: "ok", result: "Done" },
        { id: "terminal", label: "Terminal", icon: "term" },
        { id: "basalt", label: "Basalt", icon: "chip" },
        { id: "screenshot", label: "Screenshot", icon: "cam" },
        { id: "lock", label: "Lock PC", icon: "lock" },
        { id: "sleep", label: "Sleep", icon: "moon", hold: true },
        { id: "shutdown", label: "Shut down", icon: "power", hold: true },
      ],
      recent: ["Record", "Terminal", "Mute Discord", "Screenshot"],
    },
  });
});
