import { useEffect, useRef } from "react";

/**
 * The Car Thing's controls, as the page hears them. On the device the dial and buttons arrive
 * as keys; on a PC the same keys and the mouse wheel stand in for them.
 *
 *   dial turn     ArrowLeft / ArrowRight, or the mouse wheel
 *   dial press    Enter
 *   dial hold     Enter held for HOLD_MS (a hold never also counts as a press)
 *   back          Escape
 *   buttons 1-4   the digits 1 to 4
 */
export interface CarThingInput {
  onTurn?(steps: number): void;
  onPress?(): void;
  onHold?(): void;
  onBack?(): void;
  onButton?(index: number): void;
}

export const HOLD_MS = 600;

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
      const h = latest.current;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        h.onTurn?.(event.key === "ArrowRight" ? 1 : -1);
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (down) return; // A held key repeats: only the first one starts the hold.
        down = true;
        held = false;
        holdTimer = setTimeout(() => {
          held = true;
          latest.current.onHold?.();
        }, HOLD_MS);
      } else if (event.key === "Escape") {
        h.onBack?.();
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
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY !== 0) latest.current.onTurn?.(event.deltaY > 0 ? 1 : -1);
    };

    addEventListener("keydown", onKeyDown);
    addEventListener("keyup", onKeyUp);
    addEventListener("wheel", onWheel, { passive: true });
    return () => {
      clearTimeout(holdTimer);
      removeEventListener("keydown", onKeyDown);
      removeEventListener("keyup", onKeyUp);
      removeEventListener("wheel", onWheel);
    };
  }, []);
}
