import { useCallback, useEffect, useRef, useState } from "react";
import { HOLD_CONFIRM_MS, holdConfirmed, holdProgress, type Hold } from "./hold";

/**
 * Runs a hold: `start(id)` when a finger goes down, `end()` when it comes up. While it lasts,
 * `progress` climbs from 0 to 1; if it reaches 1, `onConfirm(id)` is called once and the hold
 * ends. Letting go early ends it with nothing called.
 */
export function useHold(onConfirm: (id: string) => void): {
  holding: string | null;
  progress: number;
  start(id: string): void;
  end(): void;
} {
  const [hold, setHold] = useState<Hold | null>(null);
  const [progress, setProgress] = useState(0);
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;

  useEffect(() => {
    if (!hold) return;
    // Thirty redraws a second is smooth enough for a ring, and gentle on the Car Thing.
    const timer = setInterval(() => {
      const now = Date.now();
      setProgress(holdProgress(hold, now));
      if (holdConfirmed(hold, now)) {
        clearInterval(timer);
        setHold(null);
        setProgress(0);
        confirm.current(hold.id);
      }
    }, 33);
    return () => clearInterval(timer);
  }, [hold]);

  const start = useCallback((id: string) => {
    setProgress(0);
    setHold({ id, since: Date.now() });
  }, []);
  const end = useCallback(() => {
    setHold(null);
    setProgress(0);
  }, []);

  return { holding: hold?.id ?? null, progress, start, end };
}

export { HOLD_CONFIRM_MS };
