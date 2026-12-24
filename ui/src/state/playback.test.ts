import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { moodOf } from "../mascots/mood";
import { sayAbout } from "../mascots/says";
import { play, startPlayback } from "./playback";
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
    expect(first.moods).toEqual(["nap", "idle", "music", "typing", "music", "hot", "music", "cheer", "nap"]);
    expect(first.lines).toEqual(["♪ Paper Lanterns", "♪ Low Tide Radio", "Basalt is done", "Running hot", "Cooled down", "5 minutes left", "Desktop went to sleep", "Desktop is back"]);
    const second = loop(first.state, STORY_SEC);
    expect(second.moods).toEqual(first.moods);
    expect(second.lines).toEqual(["♪ Night Drive", "♪ Paper Lanterns", ...first.lines.slice(2)]);
  });

  it("still answers the controls during the story", () => {
    const state = start("scene=story");
    expect(play(state, { type: "togglePlay" }).data.media.playing).toBe(true);
    expect(play(state, { type: "showDeckPage", index: 99 })).toBe(state);
  });
});
