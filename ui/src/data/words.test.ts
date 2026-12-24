import { describe, expect, it } from "vitest";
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
      NO_TIMER: "No timer set",
    });
  });
  it("say no two things with the same words", () => {
    const all = Object.values(words);
    expect(new Set(all).size).toBe(all.length);
  });
});
