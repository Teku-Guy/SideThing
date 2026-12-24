import { useEffect, useRef, useState } from "react";
import { AWAKE, isIdle, stepWake, type WakeInput } from "./idle";

/** Every event one touch, key press or turn can arrive as. */
const HEARD = [
  "pointerdown", "pointermove", "pointerup", "pointercancel",
  "touchstart", "touchend", "touchcancel",
  "mousedown", "mouseup", "click", "auxclick", "dblclick", "contextmenu",
  "keydown", "keyup", "wheel",
] as const;
/** These must be able to say no to the browser as well. A touch's own events only must not get through. */
const passive = (name: string) => name.startsWith("touch");

function inputOf(event: Event): WakeInput {
  switch (event.type) {
    case "pointerdown":
      return { type: "pointerDown", id: (event as PointerEvent).pointerId, primary: (event as PointerEvent).isPrimary };
    case "pointermove":
      return { type: "pointerMove", id: (event as PointerEvent).pointerId };
    case "pointerup":
    case "pointercancel":
      return { type: "pointerEnd", id: (event as PointerEvent).pointerId };
    case "keydown":
      return { type: "keyDown", key: keyOf(event as KeyboardEvent), repeat: (event as KeyboardEvent).repeat };
    case "keyup":
      return { type: "keyUp", key: keyOf(event as KeyboardEvent) };
    case "wheel":
      return { type: "wheel", at: Date.now() };
    case "click":
      return { type: "click" };
    default:
      return { type: "echo" };
  }
}
/** The key itself where the browser says, because its letter changes when Shift goes down or up. */
const keyOf = (event: KeyboardEvent) => event.code || event.key;

/**
 * True once nothing has been pressed, turned or touched for `delayMs` (null: never). The first
 * input after that only wakes the screen: all of it is swallowed, down to the click a touch ends
 * in, so waking never also skips a track. `stepWake` in idle.ts decides what belongs to it.
 * With `swallow` false the input is left alone, for something that only wants to know (the buddy
 * getting drowsy), or while the display that would be woken is not showing. It may change at any time.
 */
export function useIdle(delayMs: number | null, swallow = true): boolean {
  const [idle, setIdle] = useState(false);
  const idleNow = useRef(false);
  const last = useRef(Date.now());
  const swallowing = useRef(swallow);
  swallowing.current = swallow;
  const waking = useRef(AWAKE);

  useEffect(() => {
    const set = (value: boolean) => {
      idleNow.current = value;
      setIdle(value);
    };
    last.current = Date.now();
    set(false);
    const onInput = (event: Event) => {
      const begins = event.type === "keydown" || event.type === "wheel" || event.type === "pointerdown";
      if (begins) last.current = Date.now();
      const step = stepWake(waking.current, idleNow.current && swallowing.current, inputOf(event));
      waking.current = step.state;
      if (step.swallow) {
        event.stopImmediatePropagation();
        if (!passive(event.type)) event.preventDefault();
      }
      if (step.wakes) last.current = Date.now();
      if (idleNow.current && (begins || step.wakes)) set(false);
    };
    const onBlur = () => {
      waking.current = stepWake(waking.current, false, { type: "blur" }).state;
    };
    // Capturing, so a waking input is stopped before the app's own listeners hear it.
    for (const name of HEARD) addEventListener(name, onInput, { capture: true, passive: passive(name) });
    addEventListener("blur", onBlur);
    const timer = setInterval(() => {
      if (!idleNow.current && isIdle(last.current, Date.now(), delayMs)) set(true);
    }, 500);
    return () => {
      clearInterval(timer);
      for (const name of HEARD) removeEventListener(name, onInput, { capture: true });
      removeEventListener("blur", onBlur);
    };
  }, [delayMs]);

  return idle;
}
