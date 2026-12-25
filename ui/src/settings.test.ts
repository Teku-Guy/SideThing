import { describe, expect, it } from "vitest";
import { DEFAULTS, readLengths, readSettings } from "./settings";

describe("readSettings", () => {
  it("gives the defaults with nothing set", () => {
    expect(readSettings("", null)).toEqual(DEFAULTS);
  });

  it("reads the page address", () => {
    expect(readSettings("?mode=light&fx=lite&screen=stats", null)).toEqual({
      ...DEFAULTS,
      mode: "light",
      effects: "lite",
      screen: "stats",
    });
  });

  it("uses what was saved, and lets the address win over it", () => {
    const saved = JSON.stringify({ mode: "light", effects: "lite" });
    expect(readSettings("", saved).mode).toBe("light");
    expect(readSettings("?mode=dark", saved)).toMatchObject({ mode: "dark", effects: "lite" });
  });

  it("falls back on unknown values and broken storage", () => {
    expect(readSettings("?look=nope&mode=purple&screen=x", "{not json")).toEqual(DEFAULTS);
    expect(readSettings("", JSON.stringify({ look: 7, mode: null }))).toEqual(DEFAULTS);
    expect(readSettings("", "[1,2]")).toEqual(DEFAULTS);
  });

  it("reads the stored always-on and brightness, and ignores ones that are not choices", () => {
    expect(readSettings("", JSON.stringify({ alwaysOn: "off", brightness: 30 }))).toMatchObject({ alwaysOn: "off", brightness: 30 });
    expect(readSettings("", JSON.stringify({ alwaysOn: "never", brightness: "70" }))).toEqual(DEFAULTS);
    expect(readSettings("", JSON.stringify({ brightness: 75 })).brightness).toBe(DEFAULTS.brightness);
  });

  it("never takes the screen from storage", () => {
    expect(readSettings("", JSON.stringify({ screen: "deck" })).screen).toBe("now");
  });
});

describe("readLengths", () => {
  it("gives 25 and 5 with nothing saved, or with something that is none", () => {
    for (const saved of [null, "", "{not json", "[1]", "null", "7", '{"workMin":"40","breakMin":null}']) expect(readLengths(saved)).toEqual({ workMin: 25, breakMin: 5 });
  });

  it("gives back what was saved, inside what can be set", () => {
    expect(readLengths('{"workMin":90,"breakMin":12}')).toEqual({ workMin: 90, breakMin: 12 });
    expect(readLengths('{"workMin":999,"breakMin":0}')).toEqual({ workMin: 180, breakMin: 1 });
    expect(readLengths('{"workMin":40}')).toEqual({ workMin: 40, breakMin: 5 });
  });
});
