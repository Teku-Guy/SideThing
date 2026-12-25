import { describe, expect, it } from "vitest";
import { SAMPLE } from "./sample";
import * as words from "./words";

describe("words", () => {
  it("are the ones agreed on", () => {
    expect(words).toMatchObject({
      UNKNOWN: "\u2013",
      DONE: "Done",
      HOLD_TO_RUN: "Hold to run",
      NOT_RUNNING: "Not running",
      READY: "Ready",
      PC_AWAY: "is asleep or off",
      WORK: "Work",
      BREAK: "Break",
      LIVE: "Live",
      NOTHING_PLAYING: "Nothing playing",
      NO_TILES: "No tiles yet",
      CONNECTING: "Connecting…",
      PRESS_TO_CHANGE: "Press to change",
      PRESS_TO_USE: "Press to use",
      CLASSIC: "Classic",
      LONG_FOCUS: "Long focus",
      SHORT: "Short",
      TURN_TO_CHOOSE: "Turn to choose · press to start",
      TURN_TO_SET: "Turn to set · press to keep",
      BACK_TO_UNDO: "Back to undo",
      VOLUME_UNKNOWN: "Volume not known",
      NO_ENGINES: "No AI engine found",
    });
  });
  it("say no two things with the same words", () => {
    const all = Object.values(words);
    expect(new Set(all).size).toBe(all.length);
  });

  it("tell a PC with no engine from one that has said nothing", () => {
    const nothing = { engines: [], gpus: [], cpuLoad: undefined, ramUsedGb: undefined };
    expect(words.enginesLine(nothing)).toBe("Waiting for the PC");
    expect(words.enginesLine({ ...nothing, cpuLoad: 0 })).toBe("No AI engine found");
    expect(words.enginesLine(SAMPLE.stats)).toBe("");
    expect(words.enginesLine({} as never)).toBe("Waiting for the PC");
  });

  it("write temperatures and lengths one way", () => {
    expect([84.4, 0, 1e6, undefined, NaN, -3].map(words.degrees)).toEqual(["84\u00b0", "0\u00b0", "150\u00b0", "", "", ""]);
    expect([50, 60, 190, 1440, 0, undefined, NaN].map(words.blockLengthText)).toEqual(["50 min", "1 h", "3 h 10 min", "24 h", "\u2013", "\u2013", "\u2013"]);
  });

  it("say how the link stands, and that the PC is off only when it is", () => {
    expect([words.linkOf({ pcOn: true }), words.linkOf({ pcOn: false }), words.linkOf({ pcOn: false, link: "pairing" })]).toEqual(["ok", "off", "pairing"]);
    expect(words.linkLine("off", "Desktop")).toBe("Desktop is asleep or off");
    expect(words.linkLine("unreachable", "")).toBe("Your PC is offline");
    expect([words.linkLine("ok", "Desktop"), words.linkLine("connecting", "Desktop")]).toEqual(["", ""]);
    expect(words.linkLine("pairing", "Desktop")).toBe("Pair with this PC?");
    expect(words.linkLine("attention", "Desktop")).toBe("Desktop needs your attention");
    const reasons = ["not_paired", "paired_elsewhere", "agent_unavailable", "pairing_failed", "device_storage"] as const;
    expect(new Set(reasons.map((reason) => words.linkLine("attention", "Desktop", reason))).size).toBe(5);
    for (const reason of reasons) expect(words.linkHelp("attention", reason)).not.toBe("");
    expect(words.linkHelp("ok")).toBe("");
  });

  it("say how long ago the PC was last heard", () => {
    expect([undefined, 12, 59, 60, 200, 7500].map(words.lastSeen)).toEqual(["", "Last seen 12 s ago", "Last seen 59 s ago", "Last seen 1 min ago", "Last seen 3 min ago", "Last seen 2 h 5 min ago"]);
  });
});
