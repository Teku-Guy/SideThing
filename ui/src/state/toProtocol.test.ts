import { describe, expect, it } from "vitest";
import type { SampleData } from "../data/types";
import { NO_ACTIONS } from "./actions";
import { NOTHING_YET, receive, toSampleData, type Session } from "./fromProtocol";
import { readFrame, type Frame, type MediaState, type PomodoroState } from "./protocol";
import { phaseOver } from "./timer";
import { SEEK_END_GAP_SEC, TO_PROTOCOL, toFrame, type Shown } from "./toProtocol";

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
const paused = (data: SampleData): SampleData => ({ ...data, pomodoro: { ...data.pomodoro, state: "paused" } });
const why = { cannot: expect.any(String) };

describe("to the protocol", () => {
  it("has an answer for every action, also when nothing is known yet", () => {
    expect(Object.keys(TO_PROTOCOL).sort()).toEqual([...Object.keys(NO_ACTIONS), "runHeldTile"].sort());
    const none = shown(NOTHING_YET);
    for (const call of [TO_PROTOCOL.togglePlay, TO_PROTOCOL.nextTrack, TO_PROTOCOL.togglePomodoro, TO_PROTOCOL.startSession, TO_PROTOCOL.skipPhase, TO_PROTOCOL.askStop, TO_PROTOCOL.confirmStop]) expect(call(none)).toEqual(why);
    expect(TO_PROTOCOL.runTile(none, "t1")).toEqual(why);
  });

  it("drives the player that is shown", () => {
    expect(TO_PROTOCOL.togglePlay(shown())).toEqual(player("play_pause"));
    expect(TO_PROTOCOL.nextTrack(shown())).toEqual(player("next"));
    expect(TO_PROTOCOL.previousTrack(shown())).toEqual(player("prev"));
    const at = shown().data.media;
    expect(TO_PROTOCOL.seekBy(shown(), -10)).toEqual(player("seek", Math.round(Math.max(0, at.positionSec - 10) * 1000)));
    // Never onto the very end, which would be the next track.
    expect(TO_PROTOCOL.seekBy(shown(), 1e6)).toEqual(player("seek", Math.round((at.durationSec - SEEK_END_GAP_SEC) * 1000)));
    expect(TO_PROTOCOL.seekBy(shown(known({ duration_ms: 0 })), -10)).toEqual(player("skip_seconds", -10));
    expect(TO_PROTOCOL.seekBy(shown(known({ can_seek: false })), 10)).toEqual(why);
    for (const odd of [0, NaN, Infinity]) expect(TO_PROTOCOL.seekBy(shown(), odd)).toEqual(why);
  });

  it("starts, pauses and skips", () => {
    expect(TO_PROTOCOL.togglePomodoro(shown())).toEqual(timer("pause"));
    expect(TO_PROTOCOL.togglePomodoro(shown(known({}, { phase: "idle" })))).toEqual(timer("start"));
    expect(TO_PROTOCOL.startSession(shown(known({}, { phase: "idle" })))).toEqual(timer("start"));
    expect(TO_PROTOCOL.startSession(shown())).toEqual(why);
    expect(TO_PROTOCOL.skipPhase(shown())).toEqual(timer("skip"));
    // The core stays paused over a skip, and the UI never does.
    expect(TO_PROTOCOL.skipPhase(shown(known(), paused))).toEqual(timer("skip", "start"));
    expect(TO_PROTOCOL.skipPhase(shown(known({}, { phase: "idle" })))).toEqual(why);
  });

  it("puts a changeover away without touching the timer", () => {
    const turned = shown(known(), (data) => ({ ...data, pomodoro: phaseOver(data.pomodoro) }));
    expect(TO_PROTOCOL.dismissTurn(turned)).toEqual(timer("start"));
    expect(TO_PROTOCOL.dismissTurn(shown())).toEqual(why);
  });

  it("stops with a reset, and asks by itself", () => {
    expect(TO_PROTOCOL.confirmStop(shown())).toEqual(timer("reset"));
    // Nobody saw this block begin, so it counts as a long one, which is asked about.
    expect(TO_PROTOCOL.askStop(shown())).toEqual({ local: true });
    const young = receive(receive(NOTHING_YET, frame("pomodoro.state", { ...block, phase: "idle", remaining_s: 1500 }), NOW), frame("pomodoro.state", { ...block, remaining_s: 1450 }), NOW);
    expect(TO_PROTOCOL.askStop(shown(young))).toEqual(timer("reset"));
    for (const call of [TO_PROTOCOL.askStop, TO_PROTOCOL.confirmStop]) expect(call(shown(known({}, { phase: "idle" })))).toEqual(why);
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
    expect(TO_PROTOCOL.adjustLength(shown(), "work", 5)).toEqual(why);
    const local = [TO_PROTOCOL.cancelStop(shown()), TO_PROTOCOL.dismissSummary(shown()), TO_PROTOCOL.openLength(shown(), "work"), TO_PROTOCOL.usePreset(shown(), "long"), TO_PROTOCOL.holdStart(shown(), "t1"), TO_PROTOCOL.holdEnd(shown()), TO_PROTOCOL.scrubStart(shown()), TO_PROTOCOL.showDeckPage(shown(), 1)];
    expect(local).toEqual(Array(8).fill({ local: true }));
  });

  it("makes frames that the protocol takes", () => {
    const sent = [
      TO_PROTOCOL.togglePlay(shown()), TO_PROTOCOL.seekBy(shown(), 10), TO_PROTOCOL.skipPhase(shown(known(), paused)), TO_PROTOCOL.confirmStop(shown()), TO_PROTOCOL.runHeldTile(shown(), "t1"),
    ].flatMap((one) => ("send" in one ? one.send : []));
    expect(sent).toHaveLength(6);
    for (const { type, payload } of sent) {
      const made = toFrame(type, payload, "u1", NOW + 0.4);
      expect(readFrame(JSON.stringify(made))).toEqual({ ok: true, frame: made });
      expect(made).toMatchObject({ v: 0, from: "ui", ts: NOW });
    }
  });
});
