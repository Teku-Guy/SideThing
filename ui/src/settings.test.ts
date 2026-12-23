import { describe, expect, it } from "vitest";
import { DEFAULTS, readSettings } from "./settings";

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

  it("never takes the screen from storage", () => {
    expect(readSettings("", JSON.stringify({ screen: "deck" })).screen).toBe("now");
  });
});
