import { describe, expect, it } from "vitest";
import { HOLD_CONFIRM_MS, HOLD_SLOP_PX, holdConfirmed, holdContinues, holdProgress, type Hold, type HoldSign } from "./hold";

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

describe("whether a hold may go on", () => {
  const touch: Hold = { id: "shutdown", since: 0, front: "page 0, tile 7", held: { by: "pointer", pointerId: 5, x: 100, y: 100, scale: 1 } };
  const dial: Hold = { ...touch, held: { by: "dial" } };
  const move = (x: number, over = {}): HoldSign => ({ type: "pointerMove", pointerId: 5, x, y: 100, pressed: true, onTile: true, ...over });
  const look = (over = {}): HoldSign => ({ type: "look", front: "page 0, tile 7", tileThere: true, hidden: false, ...over });
  const key = (name: string, repeat = false): HoldSign => ({ type: "keyDown", key: name, repeat });

  it.each<[string, HoldSign]>([
    ["the tile says it was let go", { type: "letGo" }],
    ["Back", key("Escape")],
    ["the settings button", key("m")],
    ["a top button", key("1")],
    ["another top button", key("4")],
    ["the window losing focus", { type: "blur" }],
    ["the page being hidden", look({ hidden: true })],
    ["something over the screen, or another screen", look({ front: null })],
    ["the tile being somewhere else", look({ front: "page 1, tile 7" })],
    ["the button being gone", look({ tileThere: false })],
  ])("%s ends a hold by touch and one by the dial", (_why, sign) => {
    expect(holdContinues(touch, sign)).toBe(false);
    expect(holdContinues(dial, sign)).toBe(false);
  });

  it.each<[string, HoldSign]>([
    ["its finger coming up", { type: "pointerUp", pointerId: 5 }],
    ["its touch being taken away", { type: "pointerCancel", pointerId: 5 }],
    ["its finger moving too far", move(100 + HOLD_SLOP_PX + 1)],
    ["its finger leaving the tile", move(103, { onTile: false })],
    ["a move with the button already up", move(100, { pressed: false })],
    ["a move to nowhere", move(Number.NaN)],
  ])("%s ends a hold by touch, and says nothing about the dial", (_why, sign) => {
    expect(holdContinues(touch, sign)).toBe(false);
    expect(holdContinues(dial, sign)).toBe(true);
  });

  it("the dial coming up ends the dial's hold only", () => {
    expect(holdContinues(dial, { type: "keyUp", key: "Enter" })).toBe(false);
    expect(holdContinues(touch, { type: "keyUp", key: "Enter" })).toBe(true);
    expect(holdContinues(dial, { type: "keyUp", key: "1" })).toBe(true);
  });

  it("goes on while nothing has changed", () => {
    for (const hold of [touch, dial]) {
      expect(holdContinues(hold, look())).toBe(true);
      expect(holdContinues(hold, key("Enter", true))).toBe(true);
      expect(holdContinues(hold, key("ArrowRight"))).toBe(true);
    }
    expect(holdContinues(touch, move(100 + HOLD_SLOP_PX))).toBe(true);
    expect(holdContinues(touch, { type: "pointerUp", pointerId: 6 })).toBe(true);
    expect(holdContinues(touch, move(400, { pointerId: 6 }))).toBe(true);
  });

  it("measures the move on the 800x480 screen, however large it is drawn", () => {
    const large: Hold = { ...touch, held: { by: "pointer", pointerId: 5, x: 100, y: 100, scale: 2 } };
    expect(holdContinues(large, move(128))).toBe(true);
    expect(holdContinues(large, move(132))).toBe(false);
  });
});
