import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { HOT_C, moodOf } from "../mascots/mood";
import { sayAbout } from "../mascots/says";
import { normalise } from "./normalise";
import { dueSteps, isScene, SCENES, STORY, STORY_SEC } from "./scenes";
import { reduce } from "./standin";

describe("the scenes", () => {
  it("quiet: nothing is going on, and the track is still known", () => {
    const quiet = SCENES.quiet(SAMPLE);
    expect(moodOf(quiet)).toBe("nap");
    expect(quiet.media).toEqual({ ...SAMPLE.media, playing: false });
    expect(quiet.pomodoro.state).toBe("setup");
  });

  it("focus: only the timer runs", () => {
    const focus = SCENES.focus(SAMPLE);
    expect(moodOf(focus)).toBe("idle");
    expect(focus.pomodoro).toEqual(SAMPLE.pomodoro);
  });

  it("music: a track plays and no model writes", () => {
    expect(moodOf(SCENES.music(SAMPLE))).toBe("music");
  });

  it("writing: the sample, untouched", () => {
    expect(moodOf(SCENES.writing(SAMPLE))).toBe("typing");
    expect(SCENES.writing(SAMPLE)).toBe(SAMPLE);
  });

  it("hot: GPU 0 is at 84 degrees", () => {
    const hot = SCENES.hot(SAMPLE);
    expect(moodOf(hot)).toBe("hot");
    expect(hot.stats.gpus[0]!.tempC).toBe(84);
    expect(hot.stats.gpus[1]).toEqual(SAMPLE.stats.gpus[1]);
  });

  it("done: work has just ended and the break runs", () => {
    const done = SCENES.done(SAMPLE);
    expect(moodOf(done)).toBe("cheer");
    expect(done.pomodoro).toMatchObject({ phase: "break", state: "running", leftSec: 600, turned: { to: "break", round: 1 } });
  });

  it("live: a stream with no length keeps playing", () => {
    const live = SCENES.live(SAMPLE);
    expect(live.media).toMatchObject({ playing: true, durationSec: 0 });
    expect(reduce(live, { type: "tick", seconds: 60 }).media).toEqual({ ...live.media, positionSec: live.media.positionSec + 60 });
  });

  it("long: a title and an artist of 90 characters, and 3 h 12 min", () => {
    const { title, artist, durationSec } = SCENES.long(SAMPLE).media;
    expect([title.length, artist.length, durationSec]).toEqual([90, 90, 11520]);
  });

  it("many: more of everything than fits, and all of it valid", () => {
    const many = SCENES.many(SAMPLE);
    expect(many.stats.gpus.filter((gpu) => gpu.tempC! >= HOT_C)).toHaveLength(2);
    expect([many.stats.gpus.length, many.stats.engines.length, many.pomodoro.round, many.pomodoro.workMin]).toEqual([4, 5, 12, 180]);
    expect(many.deck.pages.map((page) => [page.name, page.tiles.length])).toEqual([["Everyday", 8], ["Everyday 2", 8], ["Everyday 3", 4], ["Models", 6], ["Streaming", 7]]);
    expect(many.deck.pages[0]!.tiles).toEqual(many.deck.tiles);
  });

  it("are all valid data", () => {
    for (const scene of Object.values(SCENES)) expect(normalise(scene(SAMPLE))).toStrictEqual(scene(SAMPLE));
  });

  it("never changes the sample, and knows only its own names", () => {
    const before = JSON.stringify(SAMPLE);
    for (const scene of Object.values(SCENES)) scene(SAMPLE);
    expect(JSON.stringify(SAMPLE)).toBe(before);
    expect(isScene("music")).toBe(true);
    for (const name of [null, "", "story", "nope", "toString"]) expect(isScene(name)).toBe(false);
  });
});

describe("the story", () => {
  it("goes through every mood and says a line wherever something is worth one", () => {
    let data = STORY[0]!.apply(SAMPLE);
    const seen = [[STORY[0]!.name, moodOf(data), null as string | null]];
    for (const step of [...STORY.slice(1), STORY[0]!]) {
      const next = step.apply(data);
      seen.push([step.name, moodOf(next), sayAbout(data, next)]);
      data = next;
    }
    expect(seen).toEqual([
      ["quiet", "nap", null],
      ["the timer starts", "idle", "Let's focus"],
      ["music starts", "music", "♪ Paper Lanterns"],
      ["next track", "music", "♪ Low Tide Radio"],
      ["a model writes", "typing", "Basalt is on it"],
      ["the model finishes", "music", "Basalt is done"],
      ["a GPU gets hot", "hot", "Running hot"],
      ["it cools", "music", "Cooled down"],
      ["five minutes left", "music", "5 minutes left"],
      ["the break begins", "cheer", "Nice work!"],
      ["the PC sleeps", "nap", "Desktop went to sleep"],
      ["the PC wakes", "nap", "Desktop is back"],
      ["quiet", "nap", null],
    ]);
    expect(data.pomodoro).toMatchObject({ state: "setup", workMin: 50, breakMin: 10 });
  });

  it("has its steps in order, far enough apart to read a line, inside the loop", () => {
    const times = [...STORY.map((step) => step.afterSec), STORY_SEC];
    expect(times[0]).toBe(0);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(6);
  });

  it("gives each step once, when its time comes, round and round", () => {
    const names = (from: number, to: number) => dueSteps(from, to).map((step) => step.name);
    expect(names(0, 5.9)).toEqual([]);
    expect(names(5.9, 6)).toEqual(["the timer starts"]);
    expect(names(6, 7)).toEqual([]);
    expect(names(STORY_SEC - 0.5, STORY_SEC + 0.5)).toEqual(["quiet"]);
    expect(names(0, STORY_SEC)).toEqual([...STORY.slice(1).map((step) => step.name), "quiet"]);
    expect(names(STORY_SEC + 5, STORY_SEC + 7)).toEqual(["the timer starts"]);
  });

  it("does not replay every loop after a long sleep", () => {
    const due = dueSteps(5, STORY_SEC * 1000 + 9);
    expect(due.length).toBeLessThanOrEqual(STORY.length * 2);
    expect(due.at(-1)?.name).toBe("the timer starts");
  });
});
