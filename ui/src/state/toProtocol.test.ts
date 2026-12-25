import { describe, expect, it } from "vitest";
import type { SampleData } from "../data/types";
import { NO_ACTIONS } from "./actions";
import { NOTHING_YET, receive, toSampleData, type Session } from "./fromProtocol";
import { readFrame, type Frame, type MediaState, type PomodoroState } from "./protocol";
import { TO_PROTOCOL, toFrame, type Shown } from "./toProtocol";

const NOW = 1_766_140_000_000;
const frame = (type: string, payload: unknown, from = "device") => ({ v: 0, type, id: "x", ts: 1, from, payload }) as Frame;
const track: MediaState = { source: "spotify", app: "Player", title: "Song", artist: "Band", position_ms: 0, duration_ms: 9000, playing: true, can_seek: true };
const block: PomodoroState = { phase: "work", block_index: 0, blocks_total: 3, remaining_s: 100 };
const layout = { profile: "p", pages: [{ name: "One", tiles: [{ id: "t1", label: "Mute", action_id: "mute" }] }, { name: "Two", tiles: [{ id: "t2", label: "Sleep", action_id: "sleep" }] }] };

const known = (media: Partial<MediaState> = {}, timer: Partial<PomodoroState> = {}): Session =>
  [frame("agent.link", { rig: "desktop", state: "online" }), frame("media.state", { ...track, ...media }), frame("pomodoro.state", { ...block, ...timer }), frame("deck.layout", layout)].reduce(
    (session, one) => receive(session, one, NOW),
    NOTHING_YET,
  );
const shown = (session = known(), change: (data: SampleData) => SampleData = (data) => data): Shown => ({ session, data: change(toSampleData(session, NOW)) });
const player = (command: string, value?: number) => ({ send: [{ type: "media.command", payload: { source: "spotify", command, ...(value !== undefined && { value }) } }] });
const timer = (...commands: string[]) => ({ send: commands.map((command) => ({ type: "pomodoro.command", payload: { command } })) });
const why = { cannot: expect.any(String) };

describe("to the protocol", () => {
  it("has an answer for every action, also when nothing is known yet", () => {
    expect(Object.keys(TO_PROTOCOL).sort()).toEqual([...Object.keys(NO_ACTIONS), "runHeldTile"].sort());
    const none = shown(NOTHING_YET);
    for (const call of [TO_PROTOCOL.togglePlay, TO_PROTOCOL.nextTrack, TO_PROTOCOL.togglePomodoro, TO_PROTOCOL.skipBlock, TO_PROTOCOL.resetBlock]) expect(call(none)).toEqual(why);
    expect(TO_PROTOCOL.runTile(none, "t1")).toEqual(why);
  });

  it("drives the player that is shown", () => {
    expect(TO_PROTOCOL.togglePlay(shown())).toEqual(player("play_pause"));
    expect(TO_PROTOCOL.nextTrack(shown())).toEqual(player("next"));
    expect(TO_PROTOCOL.previousTrack(shown())).toEqual(player("prev"));
    expect(TO_PROTOCOL.seekBy(shown(), -10)).toEqual(player("skip_seconds", -10));
    expect(TO_PROTOCOL.seekBy(shown(known({ can_seek: false })), 10)).toEqual(why);
    for (const odd of [0, NaN, Infinity]) expect(TO_PROTOCOL.seekBy(shown(), odd)).toEqual(why);
  });

  it("starts, pauses and skips", () => {
    expect(TO_PROTOCOL.togglePomodoro(shown())).toEqual(timer("pause"));
    expect(TO_PROTOCOL.togglePomodoro(shown(known({}, { phase: "idle" })))).toEqual(timer("start"));
    expect(TO_PROTOCOL.skipBlock(shown())).toEqual(timer("skip", "pause"));
    expect(TO_PROTOCOL.skipBlock(shown(known({}, { phase: "idle" })))).toEqual(timer("start", "skip", "pause"));
    const ended = shown(known({}, { block_index: 1, phase: "break", block_done: true }));
    expect(TO_PROTOCOL.togglePomodoro(ended)).toEqual(timer("start"));
    expect(TO_PROTOCOL.skipBlock(ended)).toEqual(timer("skip"));
    expect(TO_PROTOCOL.dismissBlockDone(ended)).toEqual(timer("pause"));
    expect(TO_PROTOCOL.dismissBlockDone(shown())).toEqual(why);
  });

  it("resets only when the first block is the one to go to", () => {
    const second = { block_index: 1, phase: "break" } as const;
    for (const call of [TO_PROTOCOL.resetBlock, TO_PROTOCOL.stopTimer]) {
      expect(call(shown())).toEqual(timer("reset"));
      expect(call(shown(known({}, second)))).toEqual(why);
    }
    const ended = shown(known({}, { ...second, block_done: true }));
    expect(TO_PROTOCOL.stopTimer(ended)).toEqual(timer("reset"));
    expect(TO_PROTOCOL.resetBlock(ended)).toEqual(why);
  });

  it("runs a tile of the open page by its action", () => {
    expect(TO_PROTOCOL.runHeldTile(shown(), "t1")).toEqual({ send: [{ type: "action.run", payload: { action_id: "mute" } }] });
    expect(TO_PROTOCOL.runHeldTile(shown(), "t2")).toEqual(why);
    expect(TO_PROTOCOL.runHeldTile(shown({ ...known(), page: 1 }), "t2")).toEqual({ send: [{ type: "action.run", payload: { action_id: "sleep" } }] });
  });

  it("finds the right action on a page that was cut in two, also when ids repeat", () => {
    const tiles = (from: string, count: number) => Array.from({ length: count }, (_, i) => ({ id: `t${i % 8}`, label: "Tile", action_id: `${from}${i}` }));
    const long = frame("deck.layout", { profile: "p", pages: [{ name: "Long", tiles: tiles("long", 10) }, { name: "Two", tiles: tiles("two", 2) }] });
    const run = (page: number) => TO_PROTOCOL.runHeldTile(shown({ ...receive(known(), long, NOW), page }), "t1");
    expect([run(0), run(1), run(2)]).toEqual(["long1", "long9", "two1"].map((action_id) => ({ send: [{ type: "action.run", payload: { action_id } }] })));
  });

  it("never runs any tile of the protocol from a tap", () => {
    for (const [page, id] of [[0, "t1"], [1, "t2"]] as const) expect(TO_PROTOCOL.runTile(shown({ ...known(), page }), id)).toEqual(why);
  });

  it("never runs a tile that needs a hold from a tap, or the other way round", () => {
    const plain = shown(known(), (data) => ({ ...data, deck: { ...data.deck, tiles: data.deck.tiles.map(({ hold: _hold, ...tile }) => tile) } }));
    expect(TO_PROTOCOL.runTile(shown(), "t1")).toEqual(why);
    expect(TO_PROTOCOL.runHeldTile(shown(), "t1")).toMatchObject({ send: [{ type: "action.run" }] });
    expect(TO_PROTOCOL.runTile(plain, "t1")).toMatchObject({ send: [{ type: "action.run" }] });
    expect(TO_PROTOCOL.runHeldTile(plain, "t1")).toEqual(why);
  });

  it("says what the protocol has no message for, and what the UI does alone", () => {
    expect(TO_PROTOCOL.volumeBy(shown(), 0.05)).toEqual(why);
    expect(TO_PROTOCOL.adjustBlockMinutes(shown(), 5)).toEqual(why);
    const local = [TO_PROTOCOL.holdStart(shown(), "t1"), TO_PROTOCOL.holdEnd(shown()), TO_PROTOCOL.scrubStart(shown()), TO_PROTOCOL.showDeckPage(shown(), 1)];
    expect(local).toEqual(Array(4).fill({ local: true }));
  });

  it("makes frames that the protocol takes", () => {
    const sent = [
      TO_PROTOCOL.togglePlay(shown()), TO_PROTOCOL.seekBy(shown(), 10), TO_PROTOCOL.skipBlock(shown()), TO_PROTOCOL.resetBlock(shown()), TO_PROTOCOL.runHeldTile(shown(), "t1"),
    ].flatMap((one) => ("send" in one ? one.send : []));
    expect(sent).toHaveLength(6);
    for (const { type, payload } of sent) {
      const made = toFrame(type, payload, "u1", NOW + 0.4);
      expect(readFrame(JSON.stringify(made))).toEqual({ ok: true, frame: made });
      expect(made).toMatchObject({ v: 0, from: "ui", ts: NOW });
    }
  });
});
