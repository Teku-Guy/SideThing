import { describe, expect, it } from "vitest";
import { coverUrl, hasTrack, isLive, longClock, playedShare, sourceLine, titleSize, trackClock, volumeText } from "./media";

describe("trackClock", () => {
  it("writes minutes and two-digit seconds", () => {
    expect(trackClock(0)).toBe("0:00");
    expect(trackClock(59)).toBe("0:59");
    expect(trackClock(108)).toBe("1:48");
    expect(trackClock(252)).toBe("4:12");
  });
  it("does not tick early or break on odd input", () => {
    expect(trackClock(59.9)).toBe("0:59");
    expect(trackClock(-5)).toBe("0:00");
    expect(trackClock(Number.NaN)).toBe("0:00");
    expect(trackClock(Number.POSITIVE_INFINITY)).toBe("0:00");
  });
});

describe("volumeText", () => {
  it("is a whole percent, and never a 0 nobody reported", () => {
    expect([0, 0.604, 1, 3].map((volume) => volumeText({ volume }))).toEqual(["0%", "60%", "100%", "100%"]);
    for (const media of [{ volume: 0, volumeKnown: false as const }, { volume: Number.NaN }]) expect(volumeText(media)).toBe("\u2013");
  });
});

describe("playedShare", () => {
  it("is position over length", () => {
    expect(playedShare({ positionSec: 63, durationSec: 252 })).toBe(0.25);
  });
  it("stays between 0 and 1", () => {
    expect(playedShare({ positionSec: 300, durationSec: 252 })).toBe(1);
    expect(playedShare({ positionSec: -1, durationSec: 252 })).toBe(0);
  });
  it("is 0 when the length is unknown", () => {
    expect(playedShare({ positionSec: 10, durationSec: 0 })).toBe(0);
    expect(playedShare({ positionSec: Number.NaN, durationSec: 252 })).toBe(0);
    expect(playedShare({ positionSec: 10, durationSec: Number.POSITIVE_INFINITY })).toBe(0);
  });
});

describe("longClock", () => {
  it("reads as the track clock under an hour", () => {
    expect(longClock(0)).toBe("0:00");
    expect(longClock(252)).toBe("4:12");
    expect(longClock(3599.9)).toBe("59:59");
  });
  it("writes hours from one hour up", () => {
    expect(longClock(3600)).toBe("1:00:00");
    expect(longClock(83 * 60 + 45)).toBe("1:23:45");
    expect(longClock(3600 + 65)).toBe("1:01:05");
    expect(longClock(36000)).toBe("10:00:00");
  });
  it("survives odd input", () => {
    for (const odd of [-5, Number.NaN, Number.POSITIVE_INFINITY, undefined as never]) expect(longClock(odd)).toBe("0:00");
  });
});

describe("hasTrack and isLive", () => {
  it("tell a track, a stream and nothing apart", () => {
    expect(hasTrack({ title: "Night Drive" })).toBe(true);
    for (const title of ["", "  ", undefined as never]) expect(hasTrack({ title })).toBe(false);
    expect(isLive({ durationSec: 252 })).toBe(false);
    for (const odd of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, undefined as never]) expect(isLive({ durationSec: odd })).toBe(true);
  });
});

describe("sourceLine", () => {
  const media = { app: "Spotify", device: "Desktop" };
  it("joins the two in the order asked for", () => {
    expect(sourceLine(media)).toBe("Spotify · Desktop");
    expect(sourceLine(media, "device")).toBe("Desktop · Spotify");
  });
  it("never leaves a dot by itself", () => {
    expect(sourceLine({ ...media, app: "" })).toBe("Desktop");
    expect(sourceLine({ ...media, device: "  " }, "device")).toBe("Spotify");
    expect(sourceLine({ app: "", device: undefined as never })).toBe("");
  });
});

describe("titleSize", () => {
  const sizes = { oneLine: 48, twoLine: 32, max: 11 };
  it("goes to two smaller lines past the limit", () => {
    expect(titleSize("Night Drive", sizes)).toEqual({ size: 48, lines: 1 });
    expect(titleSize("Night Drives", sizes)).toEqual({ size: 32, lines: 2 });
    expect(titleSize("x".repeat(500), sizes)).toEqual({ size: 32, lines: 2 });
  });
  it("counts characters as a person does, without the spaces around them", () => {
    expect(titleSize("  Night Drive  ", sizes).lines).toBe(1);
    expect(titleSize("\u{1F3B5}".repeat(11), sizes).lines).toBe(1);
  });
  it("survives an empty title and an odd limit", () => {
    expect(titleSize("", { ...sizes, max: 0 }).lines).toBe(1);
    expect(titleSize("Night Drive", { ...sizes, max: Number.NaN }).lines).toBe(2);
  });
});

describe("coverUrl", () => {
  it("fetches the cover from the core the page talks to", () => {
    const art = "/art/00112233aabbccdd";
    expect(coverUrl(art, "")).toBe(art);
    expect(coverUrl(art, "?core=1&look=mono")).toBe(art);
    expect(coverUrl(art, "?core=0")).toBe(art);
    expect(coverUrl(art, "?core=example.local:8765")).toBe("http://example.local:8765/art/00112233aabbccdd");
    expect(coverUrl(art, "?core=bad%20host")).toBe(art);
  });
});
