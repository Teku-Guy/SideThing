import { describe, expect, it } from "vitest";
import { HOLD_CONFIRM_MS, holdConfirmed, holdProgress } from "./hold";

describe("hold to confirm", () => {
  const hold = { id: "shutdown", since: 1000 };

  it("fills from 0 to 1 over the hold time", () => {
    expect(holdProgress(hold, 1000)).toBe(0);
    expect(holdProgress(hold, 1000 + HOLD_CONFIRM_MS / 2)).toBe(0.5);
    expect(holdProgress(hold, 1000 + HOLD_CONFIRM_MS)).toBe(1);
    expect(holdProgress(hold, 1000 + HOLD_CONFIRM_MS * 3)).toBe(1);
  });

  it("is confirmed only once the full time has passed", () => {
    expect(holdConfirmed(hold, 1000 + HOLD_CONFIRM_MS - 1)).toBe(false);
    expect(holdConfirmed(hold, 1000 + HOLD_CONFIRM_MS)).toBe(true);
  });

  it("is nothing without a hold, and survives a clock that jumps back or is not a number", () => {
    expect(holdProgress(null, 5000)).toBe(0);
    expect(holdConfirmed(null, 5000)).toBe(false);
    expect(holdProgress(hold, 500)).toBe(0);
    expect(holdProgress(hold, Number.NaN)).toBe(0);
    expect(holdProgress(hold, 2000, 0)).toBe(0);
  });
});
