import { useEffect, useRef } from "react";

/**
 * The Car Thing's controls, as the page hears them. On the device the buttons arrive as keys
 * and the dial as a wheel, as recorded for `device/ui` in docs/input-map.md (guess: not yet
 * rechecked with this app). On a PC the same keys and the mouse wheel stand in for them.
 *
 *   dial turn     ArrowLeft / ArrowRight, or the mouse wheel
 *   dial press    Enter
 *   dial hold     Enter held for HOLD_MS (a hold never also counts as a press)
 *   back          Escape
 *   settings      m (the small fifth button at the top right)
 *   buttons 1-4   the digits 1 to 4
 */
export interface CarThingInput {
  onTurn?(steps: number): void;
  onPress?(): void;
  onHold?(): void;
  onBack?(): void;
  onSettingsButton?(): void;
  onButton?(index: number): void;
}

export const HOLD_MS = 600;
/** How far a wheel must move, in pixels, to count as one step of the dial. */
export const WHEEL_STEP = 100;

export function useCarThingInput(handlers: CarThingInput): void {
  // The latest handlers, without re-attaching the listeners every time a screen redraws.
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let held = false;
    let down = false;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      // A key held down on a PC repeats. Only its first press counts, as on the device.
      if (event.repeat) return;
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
      } else if (event.key === "Escape") {
        h.onBack?.();
      } else if (event.key === "m" || event.key === "M") {
        h.onSettingsButton?.();
      } else if (event.key >= "1" && event.key <= "4") {
        h.onButton?.(Number(event.key) - 1);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || !down) return;
      down = false;
      clearTimeout(holdTimer);
      if (!held) latest.current.onPress?.();
    };
    // A mouse wheel sends one big move per click and a trackpad many small ones, so moves are
    // added up and one step is taken per WHEEL_STEP. The device's dial is expected to arrive
    // as a sideways wheel (guess: not rechecked for this app), so both directions count.
    let wheel = 0;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // Pinch to zoom on a trackpad arrives as ctrl + wheel.
      const move = event.deltaMode === 0 ? event.deltaY + event.deltaX : (event.deltaY + event.deltaX) * WHEEL_STEP;
      wheel += move;
      const steps = Math.trunc(wheel / WHEEL_STEP);
      if (steps !== 0) {
        wheel -= steps * WHEEL_STEP;
        latest.current.onTurn?.(steps);
      }
    };
    // If the window loses focus while the dial is down, its release never arrives: forget the
    // press, so no hold fires later and the next press is not swallowed.
    const onBlur = () => {
      down = false;
      held = false;
      clearTimeout(holdTimer);
    };

    addEventListener("keydown", onKeyDown);
    addEventListener("keyup", onKeyUp);
    addEventListener("wheel", onWheel, { passive: true });
    addEventListener("blur", onBlur);
    return () => {
      clearTimeout(holdTimer);
      removeEventListener("keydown", onKeyDown);
      removeEventListener("keyup", onKeyUp);
      removeEventListener("wheel", onWheel);
      removeEventListener("blur", onBlur);
    };
  }, []);
}
