import { useEffect, useState, type RefObject } from "react";
import type { MascotState } from "./engine";

/** How long it yawns before it falls asleep. */
export const YAWN_MS = 1600;

/**
 * Keeps a mascot that is to fall asleep awake for one yawn first. `can` says whether it is able to
 * show one, and is only looked at as the nap is asked for. A touch, counted by `touch`, ends it.
 */
export function useYawn(asked: MascotState, can: RefObject<boolean>, touch: number): { state: MascotState; yawning: boolean } {
  const [seen, setSeen] = useState(asked);
  const [yawn, setYawn] = useState<number>();
  if (seen !== asked) {
    setSeen(asked);
    setYawn(asked === "nap" && can.current ? touch : undefined);
  }
  const yawning = asked === "nap" && yawn === touch;
  useEffect(() => {
    if (!yawning) return;
    const timer = setTimeout(() => setYawn(undefined), YAWN_MS);
    return () => clearTimeout(timer);
  }, [yawning]);
  return { state: yawning ? "idle" : asked, yawning };
}
