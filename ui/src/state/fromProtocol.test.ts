import { describe, expect, it } from "vitest";
import { blockDone, isReady, statusLine } from "../data/pomodoro";
import { clockTime } from "../moments/idle";
import { greetingAt, mediaShown, NO_ANSWER_MS, NOTHING_YET, openPage, ran, receive, rigShown, SILENT_MS, toSampleData, type Session } from "./fromProtocol";
import { ANSWER_SHOWN_SEC } from "./playback";
import { readFrame, type AgentLink, type Frame, type MediaState, type MessageType, type Payloads, type PomodoroState } from "./protocol";
import { faults } from "./valid";

const NOW = new Date(2026, 11, 23, 14, 32, 18).getTime();
const FILES = import.meta.glob<string>("../../../protocol/fixtures/valid/*.json", { query: "?raw", import: "default", eager: true });
const fixture = (name: string): Frame => {
  const read = readFrame(FILES[`../../../protocol/fixtures/valid/${name}.json`]!);
  if (!read.ok || !("frame" in read)) throw new Error(name);
  return read.frame;
};
const frame = <T extends MessageType>(type: T, payload: Payloads[T], from = "device") => ({ v: 0, type, id: "x", ts: 1, from, payload }) as unknown as Frame;
const after = (...frames: Frame[]): Session => frames.reduce((session, one) => receive(session, one, NOW), NOTHING_YET);
const link = (rig: string, state: "online" | "offline" | "connecting") => frame("agent.link", { rig, state } as AgentLink);
const timer = (over: Partial<PomodoroState>) => frame("pomodoro.state", { phase: "work", block_index: 0, blocks_total: 3, remaining_s: 3000, ...over });
const media = (over: Partial<MediaState>, from = "agent:desktop") =>
  frame("media.state", { source: "pc", app: "Player", title: "Song", artist: "Band", position_ms: 42_000, duration_ms: 183_000, playing: true, can_seek: true, ...over }, from);

describe("from the protocol", () => {
  it("gives valid data for nothing, for each fixture alone, and for all of them in any order", () => {
    expect(faults(toSampleData(NOTHING_YET, NOW))).toEqual([]);
    const all = Object.keys(FILES).map((path) => path.split("/").at(-1)!.replace(".json", "")).filter((name) => name !== "unknown-future-type").map(fixture);
    for (const one of all) expect(faults(toSampleData(after(one), NOW))).toEqual([]);
    for (const order of [all, [...all].reverse()]) expect(faults(toSampleData(after(...order), NOW + 5000))).toEqual([]);
  });

  it("knows nothing before the first frame: no zeroes, no PC, no timer", () => {
    const data = toSampleData(NOTHING_YET, NOW);
    expect(data.pcOn).toBe(false);
    expect(data.media.title).toBe("");
    expect(data.stats).toMatchObject({ pc: "", cpuLoad: undefined, ramUsedGb: undefined, gpus: [], engines: [] });
    expect(data.pomodoro.blocks).toEqual([]);
    expect(data.deck.pages).toEqual([]);
  });

  it("maps the stats and the engines of the PC that is shown", () => {
    const { stats, pcOn } = toSampleData(after(link("laptop", "online"), fixture("stats-snapshot-full"), fixture("engine-status-basalt-down"), fixture("stats-snapshot-minimal")), NOW);
    expect(pcOn).toBe(true);
    expect(stats).toEqual({
      pc: "Laptop",
      cpuLoad: 41.5,
      cpuThreads: undefined,
      cpuHistory: [41.5],
      ramUsedGb: 24,
      ramTotalGb: 64,
      ramHistory: [37.5],
      gpus: [
        { name: "Example GPU", load: 99, history: [99], usedGb: 8000 / 1024, totalGb: 16, watts: 310.5, tempC: 66 },
        { name: "Example GPU 2", load: 0, history: [0], usedGb: 0.5, totalGb: 8, watts: 15, tempC: 40 },
      ],
      engines: [{ name: "Basalt", running: false }],
    });
    const desktop = toSampleData(after(link("desktop", "online"), fixture("engine-status-llama-full")), NOW);
    expect(desktop.stats.engines).toEqual([{ name: "llama.cpp", running: true, tokensPerSec: 24.7, model: "example-model" }]);
  });

  it("builds the sparklines from the snapshots, and starts one again for another GPU", () => {
    const snapshot = (load: number, name = "A") =>
      frame("stats.snapshot", {
        rig: "desktop", cpu: { usage_pct: load }, ram: { used_mb: load, total_mb: 100 },
        gpus: [{ name, usage_pct: load, vram_used_mb: 1, vram_total_mb: 2, power_w: 1, temp_c: 1 }],
      });
    const session = after(link("desktop", "online"), ...Array.from({ length: 40 }, (_, i) => snapshot(i)));
    const { stats } = toSampleData(session, NOW);
    const last30 = Array.from({ length: 30 }, (_, i) => i + 10);
    expect([stats.cpuHistory, stats.ramHistory.map(Math.round), stats.gpus[0]!.history]).toEqual([last30, last30, last30]);
    expect(toSampleData(receive(session, snapshot(5, "B"), NOW), NOW).stats.gpus[0]!.history).toEqual([5]);
  });

  it("shows the first PC that is online, and that one's name", () => {
    expect(rigShown(NOTHING_YET)).toBeUndefined();
    expect(rigShown(after(link("desktop", "offline"), link("laptop", "connecting")))).toBe("desktop");
    expect(rigShown(after(link("desktop", "offline"), link("laptop", "online")))).toBe("laptop");
    for (const name of ["connecting", "offline", "pairing", "not-paired", "device-storage"]) expect(toSampleData(after(fixture(`agent-link-${name}`)), NOW).pcOn).toBe(false);
    expect(toSampleData(after(fixture("agent-link-online")), NOW).pcOn).toBe(true);
  });

  it("moves the track on between frames, no further than its end", () => {
    const at = (session: Session, laterMs: number) => toSampleData(session, NOW + laterMs).media.positionSec;
    const playing = after(link("desktop", "online"), media({}));
    expect(toSampleData(playing, NOW).media).toMatchObject({ title: "Song", artist: "Band", app: "Player", device: "Desktop", durationSec: 183, playing: true });
    expect([at(playing, 0), at(playing, 1500), at(playing, 1e6), at(playing, -5000)]).toEqual([42, 43.5, 183, 42]);
    expect(at(after(media({ playing: false })), 9000)).toBe(42);
    expect(at(after(media({ duration_ms: 0 })), 200_000)).toBe(242);
  });

  it("prefers the player that plays, then the newest, and none of a PC that is away", () => {
    const title = (...frames: Frame[]) => mediaShown(after(...frames))?.state.title;
    const spotify = (over: Partial<MediaState>) => media({ source: "spotify", title: "Album", ...over }, "device");
    expect(title(media({}), spotify({ playing: false }))).toBe("Song");
    expect(title(media({ playing: false }), spotify({ playing: false }))).toBe("Album");
    expect(title(spotify({ playing: false }), media({}), link("desktop", "offline"))).toBe("Album");
    expect(toSampleData(after(spotify({})), NOW).media.device).toBe("");
  });

  it("does not take a rig's name for anything of its own", () => {
    const { stats, pcOn } = toSampleData(after(link("constructor", "online"), link("__proto__", "online")), NOW);
    expect([stats.pc, pcOn, stats.engines]).toEqual(["Constructor", true, []]);
  });

  it("never changes what it was given, and does the same thing twice", () => {
    const session = after(link("desktop", "online"), media({}), timer({}));
    const again = after(link("desktop", "online"), media({}), timer({}));
    receive(session, timer({ remaining_s: 5 }), NOW + 1);
    expect(session).toStrictEqual(again);
    expect(toSampleData(session, NOW)).toStrictEqual(toSampleData(again, NOW));
    expect(receive(session, fixture("unknown-v2-notify"), NOW)).toBe(session);
  });
});

describe("the timer from the protocol", () => {
  const show = (session: Session, laterMs = 0) => toSampleData(session, NOW + laterMs).pomodoro;

  it("is ready before the session, runs while the frames come, and is paused when they stop", () => {
    const ready = after(timer({ phase: "idle" }));
    expect(isReady(show(ready))).toBe(true);
    expect(show(ready).blocks[0]).toEqual({ kind: "work", minutes: 50 });
    const running = receive(ready, timer({ remaining_s: 2990 }), NOW);
    expect(show(running, 1000)).toMatchObject({ running: true, current: 0, leftSec: 2990, endsAt: clockTime(new Date(NOW + 2_990_000)) });
    expect(statusLine(show(running, SILENT_MS + 1))).toBe("Paused");
  });

  it("learns each block as it comes, and fills in the others", () => {
    const session = after(timer({}), timer({ block_index: 1, phase: "break", remaining_s: 600 }), timer({ block_index: 1, phase: "break", remaining_s: 300 }));
    // The third block has not been seen: its length is the 25 minutes `normalise()` gives.
    expect(show(session)).toMatchObject({ current: 1, leftSec: 300, blocks: [{ kind: "work", minutes: 50 }, { kind: "break", minutes: 10 }, { kind: "work", minutes: 25 }] });
    // Another number of blocks is another session.
    expect(show(receive(session, timer({ blocks_total: 1 }), NOW)).blocks).toEqual([{ kind: "work", minutes: 50 }]);
  });

  it("says which block ended, also when it was the last", () => {
    const ended = show(after(timer({}), timer({ block_index: 1, phase: "break", remaining_s: 600, block_done: true })));
    expect(ended).toMatchObject({ finished: 0, current: 1, running: false, endsAt: "" });
    expect(blockDone(ended)).toMatchObject({ headline: "Break time", length: "10 minutes" });
    const over = after(timer({}), timer({ block_index: 3, phase: "idle", remaining_s: 0, block_done: true }));
    expect(show(over)).toMatchObject({ finished: 2, current: 0, leftSec: 3000 });
    expect(blockDone(show(over))!.over).toBe(true);
    expect(isReady(show(receive(over, timer({ block_index: 3, phase: "idle", remaining_s: 0 }), NOW)))).toBe(true);
  });

  it("survives counts that make no sense", () => {
    for (const odd of [{ blocks_total: 1e300 }, { blocks_total: 0 }, { block_index: 1e300 }, { block_done: true as const }, { remaining_s: 1e300 }]) {
      expect(faults(toSampleData(after(timer(odd)), NOW))).toEqual([]);
    }
  });
});

describe("the deck from the protocol", () => {
  const session = after(link("desktop", "online"), fixture("deck-layout-full"));
  const tiles = (now: Session, laterMs = 0) => toSampleData(now, NOW + laterMs).deck.tiles;

  it("shows the pages, and opens the one that was asked for", () => {
    const { deck } = toSampleData(session, NOW);
    expect(deck.pages.map((page) => page.name)).toEqual(["Main", "Stats"]);
    // An icon that is not one of ours is drawn as the plain one.
    expect(deck.tiles).toEqual([{ id: "t1", label: "Example Tile", icon: "pc" }, { id: "t2", label: "Example Tile 2", icon: "pc" }]);
    expect(tiles(openPage(session, 1)).map((tile) => tile.id)).toEqual(["t3"]);
    expect(tiles(openPage(session, 99)).map((tile) => tile.id)).toEqual(["t3"]);
  });

  it("follows a run: it waits, answers, and is quiet again", () => {
    const run = ran(session, { action_id: "a1", label: "Example Tile" }, NOW);
    expect(tiles(run)[0]!.status).toBe("running");
    expect(tiles(run)[1]).not.toHaveProperty("status");
    expect(toSampleData(run, NOW).deck.recent).toEqual(["Example Tile"]);
    expect(tiles(receive(run, fixture("action-result-ok"), NOW))[0]).toMatchObject({ status: "ok", result: "Done" });
    const failed = receive(run, fixture("action-result-failed"), NOW);
    expect(tiles(failed)[0]).toMatchObject({ status: "failed", message: "Example action failed" });
    expect(tiles(failed, ANSWER_SHOWN_SEC * 1000)[0]).not.toHaveProperty("status");
  });

  it("gives up on an answer that never comes", () => {
    const run = ran(session, { action_id: "a1", label: "Example Tile" }, NOW);
    expect(tiles(run, NO_ANSWER_MS - 1)[0]!.status).toBe("running");
    expect(tiles(run, NO_ANSWER_MS)[0]).toMatchObject({ status: "failed", message: "No answer" });
    expect(tiles(run, NO_ANSWER_MS + ANSWER_SHOWN_SEC * 1000)[0]).not.toHaveProperty("status");
  });

  it("greets by the time of day", () => {
    const at = (hour: number) => greetingAt(new Date(2026, 11, 23, hour));
    expect([4, 5, 11, 12, 17, 18].map(at)).toEqual(["Good evening", "Good morning", "Good morning", "Good afternoon", "Good afternoon", "Good evening"]);
  });
});
