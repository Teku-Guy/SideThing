import { useEffect, useRef, useState } from "react";
import { isIdle } from "./idle";

/**
 * True once nothing has been pressed, turned or touched for `delayMs` (null: never). The first
 * input after that only wakes the screen: it is swallowed, so waking never also skips a track.
 */
export function useIdle(delayMs: number | null): boolean {
  const [idle, setIdle] = useState(false);
  const idleNow = useRef(false);
  const last = useRef(Date.now());

  useEffect(() => {
    const set = (value: boolean) => {
      idleNow.current = value;
      setIdle(value);
    };
    last.current = Date.now();
    set(false);
    const onInput = (event: Event) => {
      last.current = Date.now();
      if (!idleNow.current) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      set(false);
    };
    // Capturing, so a waking input is stopped before the app's own listeners hear it.
    const events = ["keydown", "wheel", "pointerdown"] as const;
    for (const name of events) addEventListener(name, onInput, { capture: true, passive: false });
    const timer = setInterval(() => {
      if (!idleNow.current && isIdle(last.current, Date.now(), delayMs)) set(true);
    }, 500);
    return () => {
      clearInterval(timer);
      for (const name of events) removeEventListener(name, onInput, { capture: true });
    };
  }, [delayMs]);

  return idle;
}
