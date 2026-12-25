import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { reduce, TRACKS, UNDO_MS, undoAfter, type Event } from "./standin";

describe("the stand-in state", () => {
  it("moves the track and the timer on a tick, and only while they run", () => {
    const after = reduce(SAMPLE, { type: "tick", seconds: 1 });
    expect(after.media.positionSec).toBe(SAMPLE.media.positionSec + 1);
    expect(after.pomodoro.leftSec).toBe(SAMPLE.pomodoro.leftSec - 1);

    const paused = reduce(reduce(SAMPLE, { type: "togglePlay" }), { type: "togglePomodoro" });
    const still = reduce(paused, { type: "tick", seconds: 5 });
    expect(still.media.positionSec).toBe(SAMPLE.media.positionSec);
    expect(still.pomodoro.leftSec).toBe(SAMPLE.pomodoro.leftSec);
  });

  it("goes to the next track when one ends, and round to the first after the last", () => {
    const ended = reduce(SAMPLE, { type: "tick", seconds: 1000 });
    expect(ended.media.title).toBe(TRACKS[1].title);
    expect(ended.media.positionSec).toBe(0);
    const round = reduce(reduce(ended, { type: "nextTrack" }), { type: "nextTrack" });
    expect(round.media.title).toBe(TRACKS[0].title);
  });

  it("goes back to the start of a track before going to the one before it", () => {
    const restarted = reduce(SAMPLE, { type: "previousTrack" });
    expect(restarted.media.title).toBe(SAMPLE.media.title);
    expect(restarted.media.positionSec).toBe(0);
    expect(reduce(restarted, { type: "previousTrack" }).media.title).toBe(TRACKS[TRACKS.length - 1]!.title);
    const justBegun = { ...SAMPLE, media: { ...SAMPLE.media, positionSec: 3 } };
    expect(reduce(justBegun, { type: "previousTrack" }).media.title).toBe(TRACKS[TRACKS.length - 1]!.title);
  });

  it("keeps seeking and volume inside their ranges", () => {
    expect(reduce(SAMPLE, { type: "seekBy", seconds: -10 }).media.positionSec).toBe(SAMPLE.media.positionSec - 10);
    expect(reduce(SAMPLE, { type: "seekBy", seconds: -9999 }).media.positionSec).toBe(0);
    expect(reduce(SAMPLE, { type: "seekBy", seconds: 9999 }).media.positionSec).toBe(SAMPLE.media.durationSec);
    expect(reduce(SAMPLE, { type: "volumeBy", share: 5 }).media.volume).toBe(1);
    expect(reduce(SAMPLE, { type: "volumeBy", share: -5 }).media.volume).toBe(0);
    expect(reduce(SAMPLE, { type: "volumeBy", share: Number.NaN }).media.volume).toBe(SAMPLE.media.volume);
    // Ordinary steps land on whole percents, with no drift after many of them.
    expect(reduce(SAMPLE, { type: "volumeBy", share: 0.05 }).media.volume).toBe(0.65);
    let down = SAMPLE;
    for (let i = 0; i < 12; i++) down = reduce(down, { type: "volumeBy", share: -0.05 });
    expect(down.media.volume).toBe(0);
  });

  it("moves through the blocks: on to the next when one ends, skip, and reset", () => {
    const ended = reduce(SAMPLE, { type: "tick", seconds: 99999 });
    expect(ended.pomodoro.current).toBe(1);
    expect(ended.pomodoro.leftSec).toBe(SAMPLE.pomodoro.blocks[1]!.minutes * 60);
    // The same tick also ended the track: neither change may drop the other.
    expect(ended.media.title).toBe(TRACKS[1].title);
    // The new block has not started, so it must not keep the old end time.
    expect(ended.pomodoro.endsAt).toBe("");
    const last = reduce(reduce(SAMPLE, { type: "skipBlock" }), { type: "skipBlock" });
    expect(last.pomodoro.current).toBe(2);
    expect(reduce(SAMPLE, { type: "resetBlock" }).pomodoro.leftSec).toBe(SAMPLE.pomodoro.blocks[0]!.minutes * 60);
  });

  it("does not break with no blocks", () => {
    const empty = { ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, blocks: [] } };
    expect(reduce(empty, { type: "skipBlock" })).toBe(empty);
    const ticked = reduce(empty, { type: "tick", seconds: 99999 });
    expect(ticked.pomodoro.blocks).toEqual([]);
    expect(Number.isFinite(ticked.pomodoro.leftSec)).toBe(true);
  });

  it("marks the tile that ran and puts it first in recent, without repeats", () => {
    const after = reduce(SAMPLE, { type: "runTile", id: "terminal" });
    expect(after.deck.tiles.filter((tile) => tile.status === "running").map((tile) => tile.id)).toEqual(["terminal"]);
    expect(after.deck.recent).toEqual(["Terminal", "Record", "Mute Discord", "Screenshot"]);
    expect(reduce(SAMPLE, { type: "runTile", id: "nope" })).toBe(SAMPLE);
    // Sleep and Shut down need a full hold: a plain run changes nothing.
    expect(reduce(SAMPLE, { type: "runTile", id: "shutdown" })).toBe(SAMPLE);
    // After a full hold it does run, and a tile that needs no hold is not run by one.
    const held = reduce(SAMPLE, { type: "runHeldTile", id: "shutdown" });
    expect(held.deck.tiles.find((tile) => tile.id === "shutdown")?.status).toBe("running");
    expect(reduce(SAMPLE, { type: "runHeldTile", id: "terminal" })).toBe(SAMPLE);
  });

  it("shows the tiles of the page that is open, and only pages that exist", () => {
    const show = (index: number, data = SAMPLE) => reduce(data, { type: "showDeckPage", index });
    for (const [asked, page] of [[1, 1], [2, 2], [9, 2]] as const) {
      expect(show(asked).deck.page).toBe(page);
      expect(show(asked).deck.tiles).toBe(SAMPLE.deck.pages[page]!.tiles);
    }
    for (const same of [0, -1, NaN]) expect(show(same)).toBe(SAMPLE);
    expect(show(0, show(2)).deck).toEqual(SAMPLE.deck);
    const none = { ...SAMPLE, deck: { ...SAMPLE.deck, pages: [], tiles: [] } };
    expect(show(1, none)).toBe(none);
  });

  it("runs a tile only on the open page, and keeps its state there", () => {
    const models = reduce(SAMPLE, { type: "showDeckPage", index: 1 });
    expect(reduce(models, { type: "runTile", id: "terminal" })).toBe(models);
    const ran = reduce(models, { type: "runTile", id: "model-load" });
    const back = reduce(reduce(ran, { type: "showDeckPage", index: 0 }), { type: "showDeckPage", index: 1 });
    expect(back.deck.tiles[0]).toMatchObject({ id: "model-load", status: "running" });
  });

  it("plays a live stream on and on, and cannot jump in it", () => {
    for (const durationSec of [0, -1, NaN]) {
      const live = { ...SAMPLE, media: { ...SAMPLE.media, durationSec } };
      expect(reduce(live, { type: "tick", seconds: 9999 }).media).toMatchObject({ title: "Night Drive", positionSec: 108 + 9999 });
      expect(reduce(live, { type: "seekBy", seconds: 10 })).toBe(live);
      expect(reduce(live, { type: "nextTrack" }).media.title).toBe(TRACKS[1].title);
      expect(reduce(live, { type: "previousTrack" }).media.title).toBe(TRACKS[2].title);
    }
  });

  it("says when a block ends as it starts, and takes it back when it stops", () => {
    const now = new Date(2026, 11, 23, 23, 50).getTime();
    const paused = reduce(SAMPLE, { type: "togglePomodoro", now });
    expect(paused.pomodoro.endsAt).toBe("");
    expect(reduce(paused, { type: "togglePomodoro", now }).pomodoro.endsAt).toBe("12:27 AM");
    expect(reduce(paused, { type: "togglePomodoro" }).pomodoro.endsAt).toBe("");
    const ended = reduce(SAMPLE, { type: "tick", seconds: 99999 });
    expect(reduce(ended, { type: "skipBlock", now }).pomodoro).toMatchObject({ running: true, endsAt: "12:40 AM" });
    expect(reduce(SAMPLE, { type: "skipBlock", now }).pomodoro.endsAt).toBe("");
    for (const type of ["resetBlock", "stopTimer"] as const) expect(reduce(SAMPLE, { type }).pomodoro.endsAt).toBe("");
  });

  it("never changes the data it was given", () => {
    const before = JSON.stringify(SAMPLE);
    reduce(SAMPLE, { type: "runTile", id: "terminal" });
    reduce(SAMPLE, { type: "tick", seconds: 99999 });
    expect(JSON.stringify(SAMPLE)).toBe(before);
  });

  it("stops when a block runs out, and waits to be told to start or skip the next", () => {
    const ended = reduce(SAMPLE, { type: "tick", seconds: SAMPLE.pomodoro.leftSec + 5 });
    expect(ended.pomodoro).toMatchObject({ current: 1, finished: 0, running: false, leftSec: 600 });
    // More time passing changes nothing while it waits.
    expect(reduce(ended, { type: "tick", seconds: 30 }).pomodoro.leftSec).toBe(600);
    const started = reduce(ended, { type: "togglePomodoro" });
    expect(started.pomodoro.running).toBe(true);
    expect(started.pomodoro.finished).toBeUndefined();
    const skipped = reduce(ended, { type: "skipBlock" });
    expect(skipped.pomodoro).toMatchObject({ current: 2, running: true });
    expect(skipped.pomodoro.finished).toBeUndefined();
  });
});

describe("leaving a block that ended, and undoing", () => {
  const ended = reduce(SAMPLE, { type: "tick", seconds: 99999 });
  const last = reduce(reduce(SAMPLE, { type: "skipBlock" }), { type: "skipBlock" });

  it("putting the notice away keeps the next block, ready and at its place", () => {
    const later = reduce(ended, { type: "dismissBlockDone" });
    expect(later.pomodoro).toMatchObject({ current: 1, running: false, leftSec: 600 });
    expect(later.pomodoro.finished).toBeUndefined();
    expect(reduce(SAMPLE, { type: "dismissBlockDone" })).toBe(SAMPLE);
  });

  it("skipping the last block ends the session, as its running out does", () => {
    const skipped = reduce(last, { type: "skipBlock", now: 0 });
    const ranOut = reduce(reduce(last, { type: "togglePomodoro" }), { type: "tick", seconds: 99999 });
    expect(skipped.pomodoro).toEqual(ranOut.pomodoro);
    expect(skipped.pomodoro).toMatchObject({ finished: 2, current: 0, running: false });
  });

  /** Plays events and returns the data and what can be undone. */
  const play = (from: typeof SAMPLE, ...events: Event[]) =>
    events.reduce(({ data, undo }, event) => ({ data: reduce(data, event), undo: undoAfter(undo, event, data) }), { data: from, undo: null as ReturnType<typeof undoAfter> });
  const now = new Date(2026, 11, 23, 14, 32).getTime();

  it.each<[string, typeof SAMPLE, Event]>([
    ["a skip", SAMPLE, { type: "skipBlock", now }],
    ["a reset", SAMPLE, { type: "resetBlock", now }],
    ["a skip of the last block", last, { type: "skipBlock", now }],
  ])("puts the timer back to exactly what it was before %s", (_what, before, event) => {
    const { data, undo } = play(before, event, { type: "tick", seconds: 1, now: now + 1000 });
    const back = play(data, { type: "restoreTimer", pomodoro: undo!.pomodoro, now }).data.pomodoro;
    expect({ ...back, endsAt: "" }).toEqual({ ...before.pomodoro, endsAt: "" });
    // The end is worked out again: the block now ends as much later as the undo took.
    expect(back.endsAt === "").toBe(!before.pomodoro.running);
  });

  it("keeps one step, for five seconds, and lets go of it once used", () => {
    const { undo } = play(SAMPLE, { type: "skipBlock", now });
    expect(undo).toMatchObject({ what: "skip", at: now });
    expect(undoAfter(undo, { type: "tick", seconds: 1, now: now + UNDO_MS - 1 }, SAMPLE)).toBe(undo);
    expect(undoAfter(undo, { type: "tick", seconds: 1, now: now + UNDO_MS }, SAMPLE)).toBeNull();
    expect(undoAfter(undo, { type: "restoreTimer", pomodoro: SAMPLE.pomodoro }, SAMPLE)).toBeNull();
    // A reset of a block that has not begun loses nothing, so it does not push the skip out.
    const ready = reduce(SAMPLE, { type: "skipBlock" });
    expect(undoAfter(undo, { type: "resetBlock", now }, ready)).toBe(undo);
  });
});

describe("setting and stopping the timer", () => {
  const ready = reduce(SAMPLE, { type: "resetBlock" });
  const adjust = (data: typeof SAMPLE, deltaMin: number) => reduce(data, { type: "adjustBlockMinutes", deltaMin });

  it("reset stops at the full length, and skip leaves the next block ready", () => {
    expect(ready.pomodoro).toMatchObject({ current: 0, running: false, leftSec: 3000, endsAt: "" });
    expect(reduce(SAMPLE, { type: "skipBlock" }).pomodoro).toMatchObject({ current: 1, running: false, leftSec: 600 });
  });

  it("changes the current block only, and counts down from the new length", () => {
    const longer = adjust(ready, 15);
    expect(longer.pomodoro.blocks.map((block) => block.minutes)).toEqual([65, 10, 50]);
    expect(longer.pomodoro.leftSec).toBe(65 * 60);
    expect(adjust(longer, -20).pomodoro.leftSec).toBe(45 * 60);
    const running = reduce(reduce(longer, { type: "togglePomodoro" }), { type: "tick", seconds: 10 });
    expect(running.pomodoro).toMatchObject({ running: true, leftSec: 65 * 60 - 10 });
    expect(reduce(running, { type: "resetBlock" }).pomodoro.leftSec).toBe(65 * 60);
  });

  it("stays from 5 to 180 minutes", () => {
    expect(adjust(ready, 999).pomodoro.leftSec).toBe(180 * 60);
    expect(adjust(ready, -999).pomodoro.leftSec).toBe(5 * 60);
    expect(adjust(ready, NaN)).toBe(ready);
  });

  it("does nothing while running, part way through, after a block ended, or with no blocks", () => {
    const paused = reduce(SAMPLE, { type: "togglePomodoro" });
    const ended = reduce(SAMPLE, { type: "tick", seconds: 99999 });
    const empty = { ...ready, pomodoro: { ...ready.pomodoro, blocks: [] } };
    for (const data of [SAMPLE, paused, ended, empty]) expect(adjust(data, 5)).toBe(data);
    expect(reduce(empty, { type: "stopTimer" })).toBe(empty);
  });

  it("stop makes the current block ready, or the first one when a block had just ended", () => {
    const paused = reduce(SAMPLE, { type: "togglePomodoro" });
    for (const data of [SAMPLE, paused]) expect(reduce(data, { type: "stopTimer" }).pomodoro).toEqual(ready.pomodoro);
    const ended = reduce(SAMPLE, { type: "tick", seconds: 99999 });
    const stopped = reduce(ended, { type: "stopTimer" }).pomodoro;
    expect(stopped).toMatchObject({ current: 0, running: false, leftSec: 3000 });
    expect(stopped.finished).toBeUndefined();
  });
});
