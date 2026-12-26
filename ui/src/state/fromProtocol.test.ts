import { describe, expect, it } from "vitest";
import { bigTime, nextLine, phaseLengthText, primaryLabel, statusLine, turnedWords } from "../data/pomodoro";
import { clockShown, linkShown, mediaShown, NO_ANSWER_MS, NOTHING_YET, openPage, ran, receive, rigShown, SILENT_MS, STALE_MS, toSampleData, type Session } from "./fromProtocol";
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

  it("knows nothing before the first frame: no zeroes, no PC, and a timer that has not started", () => {
    const data = toSampleData(NOTHING_YET, NOW);
    expect(data.pcOn).toBe(false);
    expect(data.media.title).toBe("");
    expect(data.stats).toMatchObject({ pc: "", cpuLoad: undefined, ramUsedGb: undefined, gpus: [], engines: [] });
    expect(data.pomodoro).toMatchObject({ state: "setup", workMin: 25, breakMin: 5 });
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
    expect([at(playing, 0), at(playing, 1500), at(playing, -5000)]).toEqual([42, 43.5, 42]);
    expect(at(after(media({ position_ms: 180_000 })), 9000)).toBe(183);
    expect(at(after(media({ playing: false })), 9000)).toBe(42);
    expect(at(after(media({ duration_ms: 0, position_ms: 200_000 })), 9000)).toBe(209);
  });

  it("stops the track once its sender has been silent too long, and goes on while it is heard", () => {
    const at = (session: Session, laterMs: number) => toSampleData(session, NOW + laterMs).media;
    const playing = after(link("desktop", "online"), media({}));
    expect(at(playing, STALE_MS - 1).playing).toBe(true);
    for (const later of [STALE_MS, 30 * 60_000]) expect(at(playing, later)).toMatchObject({ title: "Song", positionSec: 52, playing: false });
    // Stats from the same PC show that it is still there. A frame of another sender does not.
    const stats = (from: string) => receive(playing, { ...fixture("stats-snapshot-minimal"), from } as Frame, NOW + 20_000);
    expect(at(stats("agent:desktop"), 25_000)).toMatchObject({ positionSec: 67, playing: true });
    expect(at(stats("agent:laptop"), 25_000)).toMatchObject({ positionSec: 52, playing: false });
  });

  it("forgets the readings of a PC that has gone silent, and says since when", () => {
    const session = after(link("laptop", "online"), fixture("stats-snapshot-full"), fixture("engine-status-basalt-down"));
    const fresh = toSampleData(session, NOW + STALE_MS - 1);
    expect([fresh.stats.cpuLoad, fresh.staleSec]).toEqual([41.5, undefined]);
    const old = toSampleData(session, NOW + 30 * 60_000);
    expect(old).toMatchObject({ pcOn: true, staleSec: 1800 });
    expect(old.stats).toMatchObject({ pc: "Laptop", cpuLoad: undefined, ramUsedGb: undefined, ramTotalGb: undefined, cpuHistory: [], ramHistory: [], engines: [] });
    expect(old.stats.gpus).toEqual(["Example GPU", "Example GPU 2"].map((name) => ({ name, history: [], load: undefined, usedGb: undefined, totalGb: undefined, watts: undefined })));
    expect(faults(old)).toEqual([]);
    // The next snapshot counts at once, and begins the sparklines again.
    const back = toSampleData(receive(session, fixture("stats-snapshot-full"), NOW + 30 * 60_000), NOW + 30 * 60_000);
    expect([back.staleSec, back.stats.cpuHistory]).toEqual([undefined, [41.5]]);
    expect(toSampleData(NOTHING_YET, NOW + 1e9)).not.toHaveProperty("staleSec");
  });

  it("drops an engine's old rate while its PC is still heard", () => {
    const writes = after(link("desktop", "online"), fixture("engine-status-llama-full"));
    const heard = receive(writes, frame("stats.snapshot", { rig: "desktop", cpu: { usage_pct: 1 }, ram: { used_mb: 1, total_mb: 2 }, gpus: [] }, "agent:desktop"), NOW + STALE_MS);
    expect(toSampleData(heard, NOW + STALE_MS).stats.engines).toEqual([{ name: "llama.cpp", running: true, model: "example-model" }]);
    expect(toSampleData(writes, NOW + STALE_MS).stats.engines).toEqual([]);
  });

  it("says how the link stands, and never that the PC is off", () => {
    const shows = (...frames: Frame[]) => {
      const { pcOn, link, linkReason } = toSampleData(after(...frames), NOW);
      return [pcOn, link, linkReason];
    };
    expect(shows()).toEqual([false, "connecting", undefined]);
    expect(shows(link("desktop", "connecting"))).toEqual([false, "connecting", undefined]);
    expect(shows(link("desktop", "online"))).toEqual([true, "ok", undefined]);
    expect(shows(link("desktop", "offline"))).toEqual([false, "unreachable", undefined]);
    expect(shows(fixture("agent-link-pairing"))).toEqual([false, "pairing", undefined]);
    for (const reason of ["not_paired", "paired_elsewhere", "agent_unavailable", "pairing_failed", "device_storage"] as const) {
      expect(shows(frame("agent.link", { rig: "desktop", state: "attention", reason }))).toEqual([false, "attention", reason]);
    }
    expect(linkShown(NOTHING_YET, "desktop")).toEqual({ link: "connecting" });
  });

  it("prefers the player that plays, then the newest, and none of a PC that is away", () => {
    const title = (...frames: Frame[]) => mediaShown(after(...frames))?.state.title;
    const spotify = (over: Partial<MediaState>) => media({ source: "spotify", title: "Album", ...over }, "device");
    expect(title(media({}), spotify({ playing: false }))).toBe("Song");
    expect(title(media({ playing: false }), spotify({ playing: false }))).toBe("Album");
    expect(title(spotify({ playing: false }), media({}), link("desktop", "offline"))).toBe("Album");
    expect(toSampleData(after(spotify({})), NOW).media.device).toBe("");
  });

  it("takes a cover only when it is the core's own path", () => {
    const art = (art_url?: string) => toSampleData(after(media({ ...(art_url !== undefined && { art_url }) })), NOW).media.art;
    expect(art("/art/00112233aabbccdd")).toBe("/art/00112233aabbccdd");
    expect(art()).toBeUndefined();
    for (const other of ["art:00112233aabbccdd", "/art/00112233AABBCCDD", "/art/0011", "https://example.com/a.png", '/art/00112233aabbccdd")'])
      expect(art(other)).toBeUndefined();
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

describe("the time of day from the protocol", () => {
  const T = Date.UTC(2026, 11, 23, 22, 0, 0);
  const time = (time_ms: number, rest: { utc_offset_min?: number; rough?: true } = {}) => frame("time.now", { time_ms, ...rest });
  const hear = (session: Session, one: Frame, laterMs = 0) => receive(session, one, NOW + laterMs);

  it("has no clock until the core says the time", () => {
    expect(clockShown(NOTHING_YET, NOW)).toBeUndefined();
    expect(toSampleData(after(fixture("agent-link-online"), fixture("stats-snapshot-full")), NOW)).not.toHaveProperty("clock");
  });

  it("takes the time and the offset of the frame, and counts on from when it arrived", () => {
    const session = after(fixture("time-now-pc"));
    expect(toSampleData(session, NOW).clock).toEqual({ epochMs: 1766140060128, utcOffsetMin: -480 });
    expect(toSampleData(session, NOW + 90_000).clock).toEqual({ epochMs: 1766140060128 + 90_000, utcOffsetMin: -480 });
    // The frame's own `ts` and the device's clock play no part: only how long ago it arrived.
    expect(clockShown(receive(NOTHING_YET, fixture("time-now-pc"), 5), 1005)).toEqual({ epochMs: 1766140060128 + 1000, utcOffsetMin: -480 });
    expect(faults(toSampleData(session, NOW + 90_000))).toEqual([]);
  });

  it("shows no clock for a rough time", () => {
    expect(toSampleData(after(fixture("time-now-rough")), NOW)).not.toHaveProperty("clock");
    expect(clockShown(after(time(T, { utc_offset_min: 60, rough: true })), NOW + 60_000)).toBeUndefined();
  });

  it("shows no clock while no offset was ever heard", () => {
    expect(toSampleData(after(time(T)), NOW)).not.toHaveProperty("clock");
    expect(clockShown(after(time(T), time(T + 60_000)), NOW)).toBeUndefined();
  });

  it("keeps the offset it heard when a later frame leaves it out", () => {
    const session = hear(after(time(T, { utc_offset_min: 60 })), time(T + 60_000), 60_000);
    expect(clockShown(session, NOW + 61_000)).toEqual({ epochMs: T + 61_000, utcOffsetMin: 60 });
    // Also the one a rough time came with, once a real time follows.
    expect(clockShown(after(time(T - 9e6, { utc_offset_min: -300, rough: true }), time(T)), NOW)).toEqual({ epochMs: T, utcOffsetMin: -300 });
  });

  it("lets a later frame take the place of an earlier one, with its own time and offset", () => {
    const first = after(time(T, { utc_offset_min: 60 }));
    // The PC's clock was put back, and its zone changed.
    const second = hear(first, time(T - 3_600_000, { utc_offset_min: 120 }), 30_000);
    expect(clockShown(second, NOW + 40_000)).toEqual({ epochMs: T - 3_600_000 + 10_000, utcOffsetMin: 120 });
  });

  it("lets a real time take the place of a rough one, and never the other way round", () => {
    const rough = after(time(T - 9e6, { rough: true }));
    const real = hear(rough, time(T, { utc_offset_min: 60 }), 1000);
    expect(clockShown(real, NOW + 1000)).toEqual({ epochMs: T, utcOffsetMin: 60 });
    const again = hear(real, time(T - 9e6, { utc_offset_min: 0, rough: true }), 2000);
    expect(again).toBe(real);
    expect(clockShown(again, NOW + 2000)).toEqual({ epochMs: T + 1000, utcOffsetMin: 60 });
    // A newer rough time does take the place of an older rough one, and is still not shown.
    expect(hear(rough, time(T - 8e6, { rough: true }), 1000).time).toMatchObject({ timeMs: T - 8e6, rough: true });
  });

  it("gives no clock for an offset that no zone has", () => {
    expect(toSampleData(after(time(T, { utc_offset_min: 6000 })), NOW)).not.toHaveProperty("clock");
  });
});

describe("the timer from the protocol", () => {
  const show = (session: Session, laterMs = 0) => toSampleData(session, NOW + laterMs).pomodoro;

  it("is at its setup before the session, runs while the frames come, and is paused when they stop", () => {
    const ready = after(timer({ phase: "idle" }));
    expect(show(ready)).toMatchObject({ state: "setup", workMin: 50 });
    const running = receive(ready, timer({ remaining_s: 2990 }), NOW);
    expect(show(running, 1000)).toMatchObject({ state: "running", phase: "work", round: 1, leftSec: 2990, endsAt: "" });
    // Once the core has said the time of day, it says when the phase ends: both frames are a second old by then.
    const told = receive(running, frame("time.now", { time_ms: Date.UTC(2026, 11, 23, 23, 30, 0), utc_offset_min: 60 }), NOW);
    const clock = { epochMs: Date.UTC(2026, 11, 23, 23, 30, 1), utcOffsetMin: 60 };
    expect(toSampleData(told, NOW + 1000)).toMatchObject({ clock, pomodoro: { state: "running", endsAt: "1:19 AM" } });
    expect(toSampleData(running, NOW + 1000)).not.toHaveProperty("clock");
    // A rough time is no time of day, so it gives no end time either.
    const rough = receive(running, frame("time.now", { time_ms: Date.UTC(2026, 11, 23, 23, 30, 0), utc_offset_min: 60, rough: true }), NOW);
    expect(toSampleData(rough, NOW + 1000)).toMatchObject({ pomodoro: { state: "running", endsAt: "" } });
    expect(statusLine(show(running, SILENT_MS + 1))).toBe("Paused");
  });

  it("learns the two lengths as the blocks come, and counts the rounds", () => {
    const work = after(timer({ phase: "idle" }), timer({}));
    expect(nextLine(show(work))).toBe("Next: Break");
    const session = [timer({ block_index: 1, phase: "break", remaining_s: 600 }), timer({ block_index: 1, phase: "break", remaining_s: 300 })].reduce((all, one) => receive(all, one, NOW), work);
    expect(show(session)).toMatchObject({ phase: "break", round: 1, roundsDone: 1, leftSec: 300, workMin: 50, breakMin: 10 });
    expect(show(receive(session, timer({ block_index: 2 }), NOW))).toMatchObject({ phase: "work", round: 2, roundsDone: 1, breakMin: 10 });
    // Another number of blocks is another session.
    expect(show(receive(session, timer({ blocks_total: 1 }), NOW))).toMatchObject({ workMin: 0, breakMin: 0 });
  });

  it("invents no length for a block it did not see begin", () => {
    const joined = after(timer({ remaining_s: 24 * 60 + 50 }));
    expect(show(joined)).toMatchObject({ state: "running", leftSec: 1490 });
    expect(phaseLengthText(show(joined))).toBe("\u2013");
    // Paused with a whole number of minutes left is still paused, not a timer that has not started.
    const paused = show(after(timer({ remaining_s: 25 * 60 })), SILENT_MS + 1);
    expect([paused.state, statusLine(paused), primaryLabel(paused)]).toEqual(["paused", "Paused", "Resume"]);
    // A block that began while the UI was not listening is not taken for a shorter one.
    expect(show(after(timer({ phase: "idle" }), timer({ block_index: 1, phase: "break", remaining_s: 432 }))).breakMin).toBe(0);
    // One that began a second ago is.
    expect(show(after(timer({ phase: "idle" }), timer({ block_index: 1, phase: "break", remaining_s: 599 }))).breakMin).toBe(10);
  });

  it("shows a block of four hours and of a day whole", () => {
    for (const [hours, text] of [[4, "4:00"], [24, "24:00"]] as const) {
      const ready = show(after(timer({ phase: "idle", remaining_s: hours * 3600 })));
      expect([ready.workMin, ready.state]).toEqual([hours * 60, "setup"]);
      expect(bigTime(ready.leftSec)).toMatchObject({ text, unit: "h" });
    }
  });

  it("shows that a block has just begun, for a few seconds of it, and goes on running", () => {
    const begun = after(timer({ phase: "idle" }), timer({ block_index: 1, phase: "break", remaining_s: 600, block_done: true }));
    expect(show(begun)).toMatchObject({ state: "running", phase: "break", turned: { to: "break", round: 1 } });
    expect(turnedWords(show(begun))).toMatchObject({ line: "Break time · 10 min" });
    // The core keeps saying so until somebody touches the device.
    expect(show(receive(begun, timer({ block_index: 1, phase: "break", remaining_s: 595, block_done: true }), NOW))).not.toHaveProperty("turned");
  });

  it("is back at its setup after the core's last block", () => {
    expect(show(after(timer({ phase: "idle" }), timer({ block_index: 3, phase: "idle", remaining_s: 0, block_done: true })))).toMatchObject({ state: "setup", workMin: 50 });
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
    expect(deck.tiles).toEqual([{ id: "t1", label: "Example Tile", icon: "pc", hold: true }, { id: "t2", label: "Example Tile 2", icon: "pc", hold: true }]);
    expect(tiles(openPage(session, 1)).map((tile) => tile.id)).toEqual(["t3"]);
    expect(tiles(openPage(session, 99)).map((tile) => tile.id)).toEqual(["t3"]);
  });

  it("asks for a full hold on every tile, whatever it is called", () => {
    const names = ["Shut down", "Mute", "Screenshot"].map((label) => ({ id: label, label, icon: "mic", action_id: label }));
    const { deck } = toSampleData(after(frame("deck.layout", { profile: "p", pages: [{ name: "A", tiles: names }, { name: "B", tiles: names }] })), NOW);
    for (const tile of [...deck.tiles, ...deck.pages.flatMap((page) => page.tiles)]) expect(tile.hold).toBe(true);
  });

  it("cuts a long page in two, and opens the second part", () => {
    const names = Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, label: `Tile ${i}`, action_id: `a${i}` }));
    const long = after(frame("deck.layout", { profile: "p", pages: [{ name: "Main", tiles: names }, { name: "More", tiles: [] }] }));
    expect(toSampleData(long, NOW).deck.pages.map((page) => page.name)).toEqual(["Main", "Main 2", "More"]);
    expect(tiles(openPage(long, 1)).map((tile) => tile.id)).toEqual(["t8", "t9"]);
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

  it("leaves the greeting to the app, which knows the time of day or knows that nobody does", () => {
    expect(toSampleData(session, NOW).deck.greeting).toBe("");
  });
});
