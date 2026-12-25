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

  it("goes into the next phase as one ends, along with everything else that happens in that tick", () => {
    const ended = reduce(SAMPLE, { type: "tick", seconds: 2262 });
    expect(ended.pomodoro).toMatchObject({ phase: "break", state: "running", leftSec: 600, turned: { to: "break", round: 1 } });
    // The same tick also ended the track: neither change may drop the other.
    expect(ended.media.title).toBe(TRACKS[1].title);
    // Nobody said what time it is, so the old end time must not stay.
    expect(ended.pomodoro.endsAt).toBe("");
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

  it("says when a phase ends as it starts, and takes it back when it stops", () => {
    const clock = { epochMs: Date.UTC(2026, 11, 23, 23, 50), utcOffsetMin: 0 };
    const paused = reduce(SAMPLE, { type: "togglePomodoro", clock });
    expect(paused.pomodoro.endsAt).toBe("");
    expect(reduce(paused, { type: "togglePomodoro", clock }).pomodoro.endsAt).toBe("12:27 AM");
    // With no time of day there is no end time, whatever the system's clock says.
    expect(reduce(paused, { type: "togglePomodoro" }).pomodoro.endsAt).toBe("");
    expect(reduce(paused, { type: "togglePomodoro", now: Date.UTC(2026, 11, 23, 23, 50) }).pomodoro.endsAt).toBe("");
    expect(reduce(SAMPLE, { type: "skipPhase", clock }).pomodoro.endsAt).toBe("12:00 AM");
    const stopped = reduce(SAMPLE, { type: "confirmStop" });
    expect(stopped.pomodoro).toMatchObject({ state: "summary", endsAt: "" });
    expect(reduce(reduce(stopped, { type: "dismissSummary" }), { type: "startSession", clock }).pomodoro.endsAt).toBe("12:40 AM");
  });

  it("says the end anew when the clock was set, and takes it back when the time is not known any more", () => {
    const clock = { epochMs: Date.UTC(2026, 11, 23, 9, 0), utcOffsetMin: 0 };
    expect(reduce(SAMPLE, { type: "clockSet", clock }).pomodoro).toEqual({ ...SAMPLE.pomodoro, endsAt: "9:37 AM" });
    expect(reduce(SAMPLE, { type: "clockSet", clock: { ...clock, utcOffsetMin: 60 } }).pomodoro.endsAt).toBe("10:37 AM");
    expect(reduce(SAMPLE, { type: "clockSet" }).pomodoro.endsAt).toBe("");
    const paused = reduce(SAMPLE, { type: "togglePomodoro" });
    expect(reduce(paused, { type: "clockSet", clock })).toBe(paused);
  });

  it("says when the phase ends that a tick has begun", () => {
    const clock = { epochMs: Date.UTC(2026, 11, 23, 15, 10, 1), utcOffsetMin: 0 };
    expect(reduce(SAMPLE, { type: "tick", seconds: 2263, clock }).pomodoro.endsAt).toBe("3:20 PM");
    expect(reduce(SAMPLE, { type: "tick", seconds: 2263 }).pomodoro.endsAt).toBe("");
    expect(reduce(SAMPLE, { type: "tick", seconds: 1, clock }).pomodoro.endsAt).toBe(SAMPLE.pomodoro.endsAt);
  });

  it("never changes the data it was given", () => {
    const before = JSON.stringify(SAMPLE);
    reduce(SAMPLE, { type: "runTile", id: "terminal" });
    reduce(SAMPLE, { type: "tick", seconds: 99999 });
    expect(JSON.stringify(SAMPLE)).toBe(before);
  });

  it("passes every event of the timer on to its rules", () => {
    const setup = reduce(reduce(SAMPLE, { type: "confirmStop" }), { type: "dismissSummary" });
    expect(setup.pomodoro).toMatchObject({ state: "setup", workMin: 50, breakMin: 10 });
    expect(reduce(setup, { type: "adjustLength", which: "break", deltaMin: 3 }).pomodoro.breakMin).toBe(13);
    expect(reduce(setup, { type: "usePreset", id: "short" }).pomodoro).toMatchObject({ state: "setup", workMin: 15, breakMin: 3, leftSec: 900 });
    for (const id of ["long", "nonsense" as never] as const) expect(reduce(setup, { type: "usePreset", id })).toBe(setup);
    const asked = reduce(SAMPLE, { type: "askStop" });
    expect(asked.pomodoro.confirmStop).toBe(true);
    expect(reduce(asked, { type: "cancelStop" }).pomodoro).toEqual(SAMPLE.pomodoro);
    const turned = reduce(SAMPLE, { type: "tick", seconds: 2262 });
    expect(reduce(turned, { type: "dismissTurn" }).pomodoro).not.toHaveProperty("turned");
    // What changes nothing gives the same data back, so nothing is drawn again.
    for (const event of [{ type: "startSession" }, { type: "cancelStop" }, { type: "dismissTurn" }, { type: "dismissSummary" }, { type: "adjustLength", which: "work", deltaMin: 5 }, { type: "usePreset", id: "classic" }] as Event[]) expect(reduce(SAMPLE, event)).toBe(SAMPLE);
  });
});

describe("undoing a skip", () => {
  /** Plays events and returns the data and what can be undone. */
  const play = (from: typeof SAMPLE, ...events: Event[]) =>
    events.reduce(({ data, undo }, event) => ({ data: reduce(data, event), undo: undoAfter(undo, event, data) }), { data: from, undo: null as ReturnType<typeof undoAfter> });
  const now = new Date(2026, 11, 23, 14, 32).getTime();
  const clock = { epochMs: Date.UTC(2026, 11, 23, 14, 32), utcOffsetMin: 0 };
  const paused = reduce(SAMPLE, { type: "togglePomodoro" });

  it.each([["running", SAMPLE], ["paused", paused]])("puts a timer that was %s back to exactly what it was", (_what, before) => {
    const { data, undo } = play(before, { type: "skipPhase", now }, { type: "tick", seconds: 3, now: now + 3000 });
    expect(data.pomodoro.phase).toBe("break");
    const back = play(data, { type: "restoreTimer", pomodoro: undo!.pomodoro, now, clock }).data.pomodoro;
    expect({ ...back, endsAt: "" }).toEqual({ ...before.pomodoro, endsAt: "" });
    // The end is worked out again: the phase now ends as much later as the undo took.
    expect(back.endsAt === "").toBe(before === paused);
  });

  it("keeps one step, for five seconds, and lets go of it once used or once the session is over", () => {
    const { undo } = play(SAMPLE, { type: "skipPhase", now });
    expect(undo).toMatchObject({ what: "skip", at: now });
    expect(undoAfter(undo, { type: "tick", seconds: 1, now: now + UNDO_MS - 1 }, SAMPLE)).toBe(undo);
    expect(undoAfter(undo, { type: "tick", seconds: 1, now: now + UNDO_MS }, SAMPLE)).toBeNull();
    expect(undoAfter(undo, { type: "restoreTimer", pomodoro: SAMPLE.pomodoro }, SAMPLE)).toBeNull();
    expect(undoAfter(undo, { type: "confirmStop" }, SAMPLE)).toBeNull();
    // The question alone ends nothing, but a session of under a minute ends without one.
    expect(undoAfter(undo, { type: "askStop" }, SAMPLE)).toBe(undo);
    expect(undoAfter(undo, { type: "askStop" }, { ...SAMPLE, pomodoro: { ...SAMPLE.pomodoro, ranSec: 30 } })).toBeNull();
  });

  it("has nothing to undo where there is no session", () => {
    const setup = reduce(reduce(SAMPLE, { type: "confirmStop" }), { type: "dismissSummary" });
    expect(undoAfter(null, { type: "skipPhase", now }, setup)).toBeNull();
  });
});
