import { describe, expect, it } from "vitest";
import type { DeckTile } from "../data/types";
import { awayLine, hasVolume, oneLineNote, timerHint, volumeLabel } from "./lines";

describe("awayLine", () => {
  it("is empty while the PC can be used", () => {
    expect([awayLine({}, "Desktop"), awayLine({ pcOn: true, link: "ok" }, "Desktop")]).toEqual(["", ""]);
  });
  it("says that the PC is off only when that is known", () => {
    expect(awayLine({ pcOn: false }, "Desktop")).toBe("Desktop is asleep or off");
    expect(awayLine({ pcOn: false, link: "off" }, "")).toBe("Your PC is asleep or off");
    const others = (["connecting", "pairing", "attention", "unreachable"] as const).map((link) => awayLine({ pcOn: false, link }, "Desktop"));
    expect(others).toEqual(["Connecting…", "Pair with this PC?", "Desktop needs your attention", "Desktop is offline"]);
    expect(awayLine({ pcOn: false, link: "attention", linkReason: "not_paired" }, "Desktop")).toBe("Not paired with this PC");
  });
});

it("the timer's hint is the undo first, then what the dial does before a session", () => {
  const focus = { index: null, scrubbing: false };
  const setup = { state: "setup" } as const;
  expect([timerHint(undefined), timerHint(undefined, setup), timerHint(focus), timerHint(focus, { state: "running" })]).toEqual(["", "", "", ""]);
  expect(timerHint({ ...focus, setting: "work" }, setup)).toBe("Turn to set · press to keep");
  expect([0, 1, 2, null].map((index) => timerHint({ ...focus, index }, setup))).toEqual(["Press to change", "Press to change", "Turn to choose · press to start", "Turn to choose · press to start"]);
  expect(timerHint({ ...focus, preset: 0 }, setup)).toBe("Press to use");
  expect(timerHint({ ...focus, undo: "skip" }, { state: "running" })).toBe("Back to undo");
});

it("a volume nobody reported is not 0", () => {
  expect([volumeLabel({ volume: 0.6 }), volumeLabel({ volume: 0 })]).toEqual(["Volume 60%", "Volume 0%"]);
  expect(volumeLabel({ volume: 0, volumeKnown: false })).toBe("Volume not known");
  expect([hasVolume({ volume: 0 }), hasVolume({ volume: 0, volumeKnown: false }), hasVolume({ volume: Number.NaN })]).toEqual([true, false, false]);
});

it("a reason that does not fit one line gives way to Didn't work", () => {
  const failed = (message: string): DeckTile => ({ id: "a", label: "Record", icon: "rec", status: "failed", message });
  expect(["The PC did not answer", "No answer", "", "No microphone was found", "ACCESS DENIED BY HOST"].map((message) => oneLineNote(failed(message)))).toEqual([
    "The PC did not answer", "No answer", "Didn't work", "Didn't work", "Didn't work",
  ]);
  expect(oneLineNote({ id: "a", label: "Record", icon: "rec", status: "running" })).toBe("Working…");
  expect(oneLineNote({ id: "a", label: "Sleep", icon: "moon", hold: true })).toBe("Hold to run");
});
