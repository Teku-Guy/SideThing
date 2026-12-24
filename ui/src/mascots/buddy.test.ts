import { describe, expect, it } from "vitest";
import { buddyFor, familyOf } from "./buddy";

describe("buddyFor", () => {
  it("is the look's own mascot when set to auto", () => {
    expect(buddyFor({ look: "green-room", buddy: "auto", buddyVersion: 0 })).toBe("wave");
    expect(buddyFor({ look: "liquid", buddy: "auto", buddyVersion: 2 })).toBe("dropC");
  });

  it("is the chosen character in the chosen version, whatever the look", () => {
    expect(buddyFor({ look: "mono", buddy: "cairn", buddyVersion: 1 })).toBe("cairnB");
  });

  it("falls back to the look's own, first version, on anything odd", () => {
    expect(buddyFor({ look: "vinyl", buddy: "nobody", buddyVersion: 0 })).toBe("disc");
    expect(buddyFor({ look: "vinyl", buddy: "auto", buddyVersion: 7 })).toBe("disc");
  });

  it("finds a character's three versions from any one of them", () => {
    expect(familyOf("mochiC")).toEqual(["mochi", "mochiB", "mochiC"]);
  });
});
