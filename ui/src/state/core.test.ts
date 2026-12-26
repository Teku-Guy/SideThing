import { expect, test } from "vitest";
import { called, closed, coreAddress, frameText, helloPayload, isWaiting, pairAnswer, pairPrompt, retryAfter, SEEK_HOLD_MS, shownData, stampOf, UNLINKED, type Linked } from "./core";
import { NO_ANSWER_MS, receive, type Session } from "./fromProtocol";
import type { Frame } from "./protocol";
import { readFrame } from "./protocol";
import { faults } from "./valid";

let sent = 0;
const frame = (type: string, payload: object, from = "device"): Frame => ({ v: 0, type, id: `t-${++sent}`, ts: 1, from, payload }) as unknown as Frame;
const heard = (session: Session, frames: Frame[], now = 0): Session => frames.reduce((kept, one) => receive(kept, one, now), session);

const ONLINE = frame("agent.link", { rig: "desktop", state: "online" });
const WORK = frame("pomodoro.state", { phase: "work", remaining_s: 1400, block_index: 0, blocks_total: 4 });
const IDLE = frame("pomodoro.state", { phase: "idle", remaining_s: 1500, block_index: 0, blocks_total: 4 });
const DECK = frame("deck.layout", { profile: "main", pages: [{ name: "Main", tiles: [{ id: "a", label: "Lights", action_id: "lights.toggle" }] }] });
const TIME = frame("time.now", { time_ms: 1_800_000_000_000, utc_offset_min: -480 });

const linkedWith = (...frames: Frame[]): Linked => ({ ...UNLINKED, session: heard(UNLINKED.session, frames) });

test("the address of the core is the page's host, or the one named", () => {
  expect(coreAddress("1", "localhost:8765")).toBe("ws://localhost:8765/ws");
  expect(coreAddress("localhost:8765", "localhost:5199")).toBe("ws://localhost:8765/ws");
  expect(coreAddress("[::1]:8765", "x")).toBe("ws://[::1]:8765/ws");
  for (const none of [null, "", "0", "http://evil.example/x", "a b", "host/path", "user@host"]) expect(coreAddress(none, "localhost:5199")).toBeNull();
});

test("the hello is one the protocol takes", () => {
  const read = readFrame(frameText("hello", helloPayload(), "ui-1", 12.6));
  expect(read).toMatchObject({ ok: true, frame: { type: "hello", from: "ui", ts: 13, payload: { role: "ui" } } });
});

test("a new try waits longer each time, up to ten seconds", () => {
  expect([0, 1, 2, 3, 4, 9].map(retryAfter)).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000]);
});

test("with nothing heard the data is valid and no PC is on", () => {
  const data = shownData(UNLINKED, 0);
  expect(faults(data)).toEqual([]);
  expect(data).toMatchObject({ pcOn: false, link: "connecting", media: { volumeKnown: false } });
});

test("what the core sends is what is shown", () => {
  const data = shownData(linkedWith(ONLINE, WORK, DECK, TIME), 500);
  expect(faults(data)).toEqual([]);
  expect(data).toMatchObject({ pcOn: true, pomodoro: { state: "running", phase: "work", leftSec: 1400 } });
  expect(data.deck.tiles.map((tile) => tile.label)).toEqual(["Lights"]);
  expect(data.clock?.epochMs).toBe(1_800_000_000_500);
});

test("a closed link forgets the core but not the time, the open page or the recent tiles", () => {
  const before = linkedWith(ONLINE, WORK, DECK, TIME);
  const { linked } = called({ ...before, local: { confirmStop: true, lengths: { workMin: 50, breakMin: 10 }, volume: { level: 0.5, atMs: 0 }, seek: null } }, { name: "runHeldTile", args: ["a"] }, shownData(before, 0), 0);
  const after = closed(linked);
  expect(after.session.links.size).toBe(0);
  expect(after.session.deck).toBeNull();
  expect(after.session.runs.size).toBe(0);
  expect(after.session.time).toBe(before.session.time);
  expect(after.session.recent).toEqual(["Lights"]);
  expect(after.local).toEqual({ confirmStop: false, lengths: { workMin: 50, breakMin: 10 }, volume: null, seek: null });
  expect(shownData(after, 60_000).clock?.epochMs).toBe(1_800_000_060_000);
});

test("a turn of the dial asks for a new level, shows it at once and steps on from it", () => {
  const song = frame("media.state", { source: "spotify", app: "Spotify", title: "Song", artist: "Band", position_ms: 0, duration_ms: 1000, playing: true, can_seek: true }, "agent:desktop");
  const level = frame("audio.state", { volume: 0.4 }, "agent:desktop");
  const turn = (linked: Linked, now: number) => called(linked, { name: "volumeBy", args: [0.05] }, shownData(linked, now), now);
  const start = linkedWith(ONLINE, song, level);
  expect(shownData(start, 0).media).toMatchObject({ volume: 0.4 });
  expect(shownData(start, 0).media.volumeKnown).toBeUndefined();

  const first = turn(start, 100);
  expect(first.send).toEqual([{ type: "media.command", payload: { source: "spotify", command: "volume", value: 0.45 } }]);
  expect(shownData(first.linked, 150).media.volume).toBe(0.45);
  // The PC has not answered yet: the second step counts on from the first.
  const second = turn(first.linked, 200);
  expect(second.send[0]!.payload).toMatchObject({ value: 0.5 });
  // Later, what the PC says is what counts again.
  expect(shownData(second.linked, 200 + 1500).media.volume).toBe(0.4);

  // A PC that does not say its volume gets no command, and the screens show none.
  const silent = linkedWith(ONLINE, song);
  expect(shownData(silent, 0).media.volumeKnown).toBe(false);
  expect(turn(silent, 0).send).toEqual([]);

  // The volume is the PC's: with nothing playing it is still shown, and the dial still sets it.
  const quiet = linkedWith(ONLINE, level);
  expect(shownData(quiet, 0).media).toMatchObject({ volume: 0.4, title: "" });
  expect(shownData(quiet, 0).media.volumeKnown).toBeUndefined();
  expect(turn(quiet, 0).send).toEqual([{ type: "media.command", payload: { source: "pc", command: "volume", value: 0.45 } }]);
  // A PC that is away has no volume to show.
  const away = linkedWith(ONLINE, level, frame("agent.link", { rig: "desktop", state: "offline" }));
  expect(shownData(away, 0).media.volumeKnown).toBe(false);
});

test("a step through the track asks for an exact place, shows it at once and steps on from it", () => {
  const song = frame("media.state", { source: "spotify", app: "Spotify", title: "Song", artist: "Band", position_ms: 60_000, duration_ms: 200_000, playing: false, can_seek: true }, "agent:desktop");
  const step = (linked: Linked, now: number, seconds = 5) => called(linked, { name: "seekBy", args: [seconds] }, shownData(linked, now), now);
  const start = linkedWith(ONLINE, song);

  const first = step(start, 100);
  expect(first.send).toEqual([{ type: "media.command", payload: { source: "spotify", command: "seek", value: 65_000 } }]);
  expect(shownData(first.linked, 150).media.positionSec).toBe(65);
  // The player has not answered yet: the second step counts on from the first.
  const second = step(first.linked, 200);
  expect(second.send[0]!.payload).toMatchObject({ command: "seek", value: 70_000 });
  // Later, what the player says is what counts again.
  expect(shownData(second.linked, 200 + SEEK_HOLD_MS).media.positionSec).toBe(60);
  // Another track came on: the place asked for was in the one before.
  const other = frame("media.state", { source: "spotify", app: "Spotify", title: "Next", artist: "Band", position_ms: 0, duration_ms: 200_000, playing: false, can_seek: true }, "agent:desktop");
  expect(shownData({ ...second.linked, session: heard(second.linked.session, [other], 250) }, 300).media.positionSec).toBe(0);

  // While it plays, the place asked for is counted on.
  const playing = linkedWith(ONLINE, frame("media.state", { source: "spotify", app: "Spotify", title: "Song", artist: "Band", position_ms: 60_000, duration_ms: 200_000, playing: true, can_seek: true }, "agent:desktop"));
  const back = step(playing, 1000, -30);
  expect(back.send[0]!.payload).toMatchObject({ command: "seek", value: 31_000 });
  expect(shownData(back.linked, 1500).media.positionSec).toBe(31.5);
});

test("a call becomes its message", () => {
  const linked = linkedWith(ONLINE, WORK);
  const pause = called(linked, { name: "togglePomodoro", args: [] }, shownData(linked, 0), 0);
  expect(pause.send).toEqual([{ type: "pomodoro.command", payload: { command: "pause" } }]);
  const volume = called(linked, { name: "volumeBy", args: [0.05] }, shownData(linked, 0), 0);
  expect(volume.send).toEqual([]);
  expect(volume.why).toMatch(/volume/);
  expect(volume.linked).toBe(linked);
});

test("a tile that runs waits for its answer and is remembered", () => {
  const linked = linkedWith(ONLINE, DECK);
  const run = called(linked, { name: "runHeldTile", args: ["a"] }, shownData(linked, 0), 100);
  expect(run.send).toEqual([{ type: "action.run", payload: { action_id: "lights.toggle" } }]);
  expect(shownData(run.linked, 200).deck.tiles[0]).toMatchObject({ status: "running" });
  expect(run.linked.session.recent).toEqual(["Lights"]);
  expect(isWaiting(run.linked.session, 200)).toBe(true);
  expect(isWaiting(run.linked.session, 100 + NO_ANSWER_MS)).toBe(false);
  const answered = { ...run.linked, session: receive(run.linked.session, frame("action.result", { action_id: "lights.toggle", ok: true }, "agent:desktop"), 300) };
  expect(isWaiting(answered.session, 300)).toBe(false);
  expect(shownData(answered, 400).deck.tiles[0]).toMatchObject({ status: "ok" });
});

test("the Stop question is the page's own: asking sends nothing, yes sends reset", () => {
  // The first block was not seen to begin, so it counts as long and Stop asks.
  const linked = linkedWith(ONLINE, WORK);
  const asked = called(linked, { name: "askStop", args: [] }, shownData(linked, 0), 0);
  expect(asked.send).toEqual([]);
  expect(shownData(asked.linked, 0).pomodoro.confirmStop).toBe(true);
  const kept = called(asked.linked, { name: "cancelStop", args: [] }, shownData(asked.linked, 0), 0);
  expect(kept.send).toEqual([]);
  expect(shownData(kept.linked, 0).pomodoro.confirmStop).toBeUndefined();
  const stopped = called(asked.linked, { name: "confirmStop", args: [] }, shownData(asked.linked, 0), 0);
  expect(stopped.send).toEqual([{ type: "pomodoro.command", payload: { command: "reset" } }]);
  expect(stopped.linked.local.confirmStop).toBe(false);
});

test("the lengths before a session are the page's own and send nothing", () => {
  const linked = linkedWith(ONLINE, IDLE);
  expect(shownData(linked, 0).pomodoro).toMatchObject({ state: "setup", workMin: 25 });
  const longer = called(linked, { name: "adjustLength", args: ["work", 5] }, shownData(linked, 0), 0);
  expect(longer.send).toEqual([]);
  expect(shownData(longer.linked, 0).pomodoro).toMatchObject({ state: "setup", workMin: 30, leftSec: 1800 });
  const preset = called(longer.linked, { name: "usePreset", args: ["long"] }, shownData(longer.linked, 0), 0);
  expect(preset.linked.local.lengths).toEqual({ workMin: 50, breakMin: 10 });
  expect(faults(shownData(preset.linked, 0))).toEqual([]);
  // In a session the core's block is what counts.
  const running = { ...preset.linked, session: receive(preset.linked.session, WORK, 0) };
  expect(shownData(running, 0).pomodoro).toMatchObject({ state: "running", leftSec: 1400 });
});

test("another deck page is opened by the page alone", () => {
  const two = frame("deck.layout", { profile: "main", pages: [{ name: "Main", tiles: [] }, { name: "More", tiles: [{ id: "b", label: "Fan", action_id: "fan" }] }] });
  const linked = linkedWith(ONLINE, two);
  const shown = called(linked, { name: "showDeckPage", args: [1] }, shownData(linked, 0), 0);
  expect(shown.send).toEqual([]);
  expect(shownData(shown.linked, 0).deck).toMatchObject({ page: 1, tiles: [{ label: "Fan" }] });
});

test("a pairing prompt is up while the core says so, and only that one can be answered", () => {
  const asks = linkedWith(frame("agent.link", { rig: "desktop", state: "pairing", offer: "o-1", replaces: true })).session;
  const prompt = pairPrompt(asks);
  expect(prompt).toEqual({ rig: "desktop", offer: "o-1", replaces: true });
  expect(pairAnswer(asks, prompt!, true)).toEqual({ rig: "desktop", offer: "o-1", accepted: true });
  expect(readFrame(frameText("agent.pair", pairAnswer(asks, prompt!, false)!, "ui-2", 5))).toMatchObject({ ok: true, frame: { type: "agent.pair" } });
  const next = receive(asks, frame("agent.link", { rig: "desktop", state: "pairing", offer: "o-2" }), 0);
  expect(pairPrompt(next)).toEqual({ rig: "desktop", offer: "o-2", replaces: false });
  expect(pairAnswer(next, prompt!, true)).toBeNull();
  const over = receive(next, frame("agent.link", { rig: "desktop", state: "attention", reason: "not_paired" }), 0);
  expect(pairPrompt(over)).toBeNull();
  expect(pairAnswer(over, prompt!, true)).toBeNull();
});

test("a frame is stamped with the core's time of day once that is known", () => {
  expect(stampOf(UNLINKED.session, 0, 42)).toBe(42);
  expect(stampOf(linkedWith(TIME).session, 2000, 42)).toBe(1_800_000_002_000);
});
