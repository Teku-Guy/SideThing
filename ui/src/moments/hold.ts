/**
 * Hold to confirm, as plain sums and one rule. A hold starts at a time; it is confirmed once it
 * has lasted HOLD_CONFIRM_MS, and `holdContinues` says whether something that happened before
 * then ends it. No timers and no page in here, so it can be tested. `useHold` feeds it.
 */
export const HOLD_CONFIRM_MS = 1500;
/** The overlay waits this long, so a tap or a swipe across the tile does not flash it. */
export const HOLD_SHOWN_AFTER_MS = 200;
/** A finger that moves further than this from where it went down, in 800x480 units, is not holding. */
export const HOLD_SLOP_PX = 15;

/** What is keeping the tile down: the dial, or one finger (or the mouse) and where it went down. */
export type HeldBy = { by: "dial" } | { by: "pointer"; pointerId: number; x: number; y: number; /** How large the stage is drawn. */ scale: number };

export interface Hold {
  /** The tile being held. */
  id: string;
  /** When the hold began, in milliseconds. */
  since: number;
  /** What was in front when it began: the screen, its page and the tile's place on it. */
  front: string;
  held: HeldBy;
}

/** Something that happened, or was looked up, while a hold runs. */
export type HoldSign =
  /** The tile's button or the dial says it was let go. */
  | { type: "letGo" }
  | { type: "pointerUp"; pointerId: number }
  | { type: "pointerCancel"; pointerId: number }
  /** `pressed` is false once the main button is up; `onTile` is false once it is off the tile. */
  | { type: "pointerMove"; pointerId: number; x: number; y: number; pressed: boolean; onTile: boolean }
  /** A key or button went down (`key` as the page hears it: 1 to 4, m, Escape, ...), or came up. */
  | { type: "keyDown"; key: string; repeat: boolean }
  | { type: "keyUp"; key: string }
  /** The window lost focus. */
  | { type: "blur" }
  /** A look at the page: what is in front now (null: something covers the tile, or it is gone), whether the button that was pressed is still there, and whether the page is hidden. */
  | { type: "look"; front: string | null; tileThere: boolean; hidden: boolean };

/** Whether a hold may go on after this. Every reason a hold ends is here. */
export function holdContinues(hold: Hold, sign: HoldSign): boolean {
  const { held } = hold;
  switch (sign.type) {
    case "letGo":
    case "blur":
      return false;
    case "pointerUp":
    case "pointerCancel":
      return held.by !== "pointer" || held.pointerId !== sign.pointerId;
    case "pointerMove": {
      if (held.by !== "pointer" || held.pointerId !== sign.pointerId) return true;
      const far = Math.hypot(sign.x - held.x, sign.y - held.y) / (held.scale > 0 ? held.scale : 1);
      // Written so that a distance that is not a number ends the hold.
      return sign.pressed && sign.onTile && far <= HOLD_SLOP_PX;
    }
    case "keyDown":
      // Any button ends it: Back, settings, a top button. Not a key repeating by itself, and not
      // the dial turning under the hand that holds it down.
      return sign.repeat || sign.key === "ArrowLeft" || sign.key === "ArrowRight";
    case "keyUp":
      return held.by !== "dial" || sign.key !== "Enter";
    case "look":
      return sign.front === hold.front && sign.tileThere && !sign.hidden;
  }
}

/** How far through the hold we are, 0 to 1. */
export function holdProgress(hold: Pick<Hold, "since"> | null, now: number, ms: number = HOLD_CONFIRM_MS): number {
  if (!hold || !(ms > 0) || !Number.isFinite(now)) return 0;
  return Math.max(0, Math.min(1, (now - hold.since) / ms));
}

/** True once the hold has lasted long enough to run the tile. */
export function holdConfirmed(hold: Pick<Hold, "since"> | null, now: number, ms: number = HOLD_CONFIRM_MS): boolean {
  return holdProgress(hold, now, ms) >= 1;
}
