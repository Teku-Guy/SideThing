import { describe, expect, it } from "vitest";
import { dialCorner } from "./buddyWalk";

describe("dialCorner", () => {
  it("goes round clockwise from the top", () => {
    expect([0, 0.3, 0.6, 1].map(dialCorner)).toEqual(["top-right", "bottom-right", "bottom-left", "top-left"]);
  });
});
