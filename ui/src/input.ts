import { useEffect, useRef } from "react";
import { maySwipeFrom, swipeOf, takesMove } from "./swipe";

/**
 * The Car Thing's controls, as the page hears them. On the device the buttons arrive as keys
 * and the dial as a wheel, as recorded for `device/ui` in docs/input-map.md and seen again with
 * this app on the device (2026-12-25): a click of the dial is a wheel event with `deltaX` 120 to the
 * right and -120 to the left, `deltaY` 0, in pixels; the dial's press is Enter, the four buttons are
 * the digits, the settings button is m and Back is Escape, each with its key coming up. On a PC the same keys and the mouse wheel stand in for them.
 * `?keys=1` shows what really arrives (`KeyProbe`), to check this list on the device.
 *
 *   dial turn     ArrowLeft / ArrowRight, or the mouse wheel
 *   dial press    Enter
 *   dial hold     Enter held for HOLD_MS (a hold never also counts as a press)
 *   dial down/up  `onPressDown` as soon as the dial goes down, `onPressUp` when it comes up,
 *                 whether that was a press or a hold. For a hold with a clock of its own, such as
 *                 Shut down on the Deck. `onPressUp` comes before `onPress`, and also when the
 *                 window loses focus with the dial down, so a hold can never be left running
 *   back          Escape
 *   settings      m (the small fifth button at the top right)
 *   swipe         a quick sideways stroke of a finger (or the mouse) across the screen. One that
 *                 begins on the track bar or anywhere else in `NO_SWIPE` (swipe.ts) is never one
 *   buttons 1-4   the digits 1 to 4: a tap is `onButton`, when the key comes up
 *   button hold   a digit held for PEEK_MS is `onPeek`, and letting go is `onPeekEnd`. A held
 *                 button never also counts as a tap (the device sends the key coming up as
 *                 well as going down). When a second button goes down before the
 *                 first is up, the first is dropped and the second counts
 */
export interface CarThingInput {
  onTurn?(steps: number): void;
  onPress?(): void;
  onPressDown?(): void;
  onPressUp?(): void;
  onHold?(): void;
  onBack?(): void;
  onSettingsButton?(): void;
  onButton?(index: number): void;
  onPeek?(index: number): void;
  /** `dropped` is true when it was not let go: another button took over, or the window lost focus. */
  onPeekEnd?(index: number, dropped: boolean): void;
  /** A finger swiped across the screen: "left" asks for the next screen, "right" for the one before. */
  onSwipe?(way: "left" | "right"): void;
}

export const HOLD_MS = 600;
/** How long a top button must stay down before it is a peek and no longer a tap. */
export const PEEK_MS = 350;
/** How far a wheel must move, in pixels, to count as one step of the dial. */
export const WHEEL_STEP = 100;
/** What one click of the device's dial sends, and of most mouse wheels. Some send `WHEEL_STEP`. */
export const WHEEL_CLICK = 120;

/** A move as big as a click is a click of a dial or a wheel, not a finger on a trackpad. */
const isClick = (move: number) => Math.abs(move) >= WHEEL_STEP;

/**
 * The steps of the dial in one wheel event. A click counts as one step whether it sends 100 or 120,
 * and nothing of it is carried over: the device's dial sends 120 a click, and counted by the
 * hundred every fifth click would be two steps. Smaller moves, as a trackpad sends them, are added
 * to `carried` and give a step per `WHEEL_STEP`.
 */
export function wheelSteps(carried: number, move: number): number {
  if (!Number.isFinite(move)) return 0;
  if (isClick(move)) return Math.sign(move) * Math.max(1, Math.round(Math.abs(move) / WHEEL_CLICK));
  return Math.trunc((carried + move) / WHEEL_STEP);
}

/**
 * The dial and the buttons arrive as keys, so the browser would ring whatever was touched last,
 * which would look like the dial's own highlight on something the dial does not act on.
 */
function dropBrowserFocus(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

export function useCarThingInput(handlers: CarThingInput): void {
  // The latest handlers, without re-attaching the listeners every time a screen redraws.
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let held = false;
    let down = false;
    let button: number | undefined;
    let peeking = false;
    let peekTimer: ReturnType<typeof setTimeout> | undefined;

    /** Forgets the button that is down. It is no longer a tap, and a peek of it ends. */
    const dropButton = () => {
      clearTimeout(peekTimer);
      if (button !== undefined && peeking) latest.current.onPeekEnd?.(button, true);
      button = undefined;
      peeking = false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (/^(Arrow(Left|Right)|Enter|Escape|[mM1-4])$/.test(event.key)) dropBrowserFocus();
      // A key held down on a PC repeats. Only its first press counts, as on the device. The
      // repeats of Enter are stopped too, or they would press whatever was touched last.
      if (event.repeat) {
        if (event.key === "Enter") event.preventDefault();
        return;
      }
      const h = latest.current;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        h.onTurn?.(event.key === "ArrowRight" ? 1 : -1);
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (down) return;
        down = true;
        held = false;
        holdTimer = setTimeout(() => {
          held = true;
          latest.current.onHold?.();
        }, HOLD_MS);
        h.onPressDown?.();
      } else if (event.key === "Escape") {
        h.onBack?.();
      } else if (event.key === "m" || event.key === "M") {
        h.onSettingsButton?.();
      } else if (event.key >= "1" && event.key <= "4") {
        // One button at a time, and the last one down wins, so rolling from one to the next works.
        dropButton();
        const index = Number(event.key) - 1;
        button = index;
        peeking = false;
        peekTimer = setTimeout(() => {
          peeking = true;
          latest.current.onPeek?.(index);
        }, PEEK_MS);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (button !== undefined && event.key === String(button + 1)) {
        const index = button;
        button = undefined;
        clearTimeout(peekTimer);
        if (peeking) latest.current.onPeekEnd?.(index, false);
        else latest.current.onButton?.(index);
        peeking = false;
        return;
      }
      if (event.key !== "Enter" || !down) return;
      down = false;
      clearTimeout(holdTimer);
      latest.current.onPressUp?.();
      if (!held) latest.current.onPress?.();
    };
    // A mouse wheel sends one big move per click and a trackpad many small ones, so moves are
    // added up and one step is taken per WHEEL_STEP. The device's dial arrives as a
    // sideways wheel (seen on the device), so both directions count.
    let wheel = 0;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // Pinch to zoom on a trackpad arrives as ctrl + wheel.
      const move = event.deltaMode === 0 ? event.deltaY + event.deltaX : (event.deltaY + event.deltaX) * WHEEL_STEP;
      const steps = wheelSteps(wheel, move);
      // A whole click leaves nothing over; small moves are added up.
      wheel = isClick(move) ? 0 : wheel + move - steps * WHEEL_STEP;
      if (steps !== 0) {
        dropBrowserFocus();
        latest.current.onTurn?.(steps);
      }
    };
    // If the window loses focus while the dial is down, its release never arrives: forget the
    // press, so no hold fires later and the next press is not swallowed.
    const onBlur = () => {
      if (down) latest.current.onPressUp?.();
      down = false;
      held = false;
      clearTimeout(holdTimer);
      dropButton();
    };

    // A swipe: where the finger went down and came up. The tap that a swipe would otherwise end
    // in is swallowed, so swiping across a button does not also press it.
    let from: { x: number; y: number; at: number; id: number } | undefined;
    const onPointerDown = (event: PointerEvent) => {
      from = undefined;
      if (!maySwipeFrom(event.target as Element | null)) return;
      from = { x: event.clientX, y: event.clientY, at: event.timeStamp, id: event.pointerId };
    };
    const onPointerUp = (event: PointerEvent) => {
      const start = from;
      from = undefined;
      if (!start || start.id !== event.pointerId) return;
      const stage = document.querySelector("[data-stage]");
      const scale = stage ? stage.getBoundingClientRect().width / 800 : 1;
      const way = swipeOf({ dx: event.clientX - start.x, dy: event.clientY - start.y, ms: event.timeStamp - start.at }, scale);
      if (!way) return;
      const swallow = (click: Event) => {
        click.stopPropagation();
        click.preventDefault();
      };
      addEventListener("click", swallow, { capture: true, once: true });
      // If no click follows (the finger left the element it started on), stop waiting for one.
      setTimeout(() => removeEventListener("click", swallow, { capture: true }), 80);
      latest.current.onSwipe?.(way);
    };
    const onPointerCancel = () => {
      from = undefined;
    };

    // The first finger of a touch, and what it went down on.
    let touch: { x: number; y: number; target: Element | null } | undefined;
    const onTouchStart = (event: TouchEvent) => {
      const finger = event.touches.length === 1 ? event.touches[0] : undefined;
      touch = finger && { x: finger.clientX, y: finger.clientY, target: event.target as Element | null };
    };
    const onTouchMove = (event: TouchEvent) => {
      const finger = event.touches[0];
      if (!touch || !finger || !event.cancelable) return;
      if (takesMove({ dx: finger.clientX - touch.x, dy: finger.clientY - touch.y }, touch.target)) event.preventDefault();
    };

    addEventListener("touchstart", onTouchStart, { passive: true });
    // Not passive: it must be able to say no to the browser.
    addEventListener("touchmove", onTouchMove, { passive: false });
    addEventListener("pointerdown", onPointerDown);
    addEventListener("pointerup", onPointerUp);
    addEventListener("pointercancel", onPointerCancel);
    addEventListener("keydown", onKeyDown);
    addEventListener("keyup", onKeyUp);
    addEventListener("wheel", onWheel, { passive: true });
    addEventListener("blur", onBlur);
    return () => {
      clearTimeout(holdTimer);
      clearTimeout(peekTimer);
      removeEventListener("touchstart", onTouchStart);
      removeEventListener("touchmove", onTouchMove);
      removeEventListener("pointerdown", onPointerDown);
      removeEventListener("pointerup", onPointerUp);
      removeEventListener("pointercancel", onPointerCancel);
      removeEventListener("keydown", onKeyDown);
      removeEventListener("keyup", onKeyUp);
      removeEventListener("wheel", onWheel);
      removeEventListener("blur", onBlur);
    };
  }, []);
}
