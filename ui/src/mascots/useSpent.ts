import { useEffect, useState } from "react";
import type { MascotState } from "./engine";

/** A cheer is over after this long: one that never ends would keep the screen bright and busy. */
export const CHEER_MS = 6000;
/** A GPU can stay hot for hours. The buddy frets about it for this long, and then it is only tired. */
export const HOT_MS = 20_000;

/** Whether a cheer or the heat has gone on for long enough to wear off. Any change of state starts over. */
export function useSpent(state: MascotState, enabled: boolean, cheerMs = CHEER_MS): boolean {
  const [spent, setSpent] = useState<MascotState>();
  const ms = !enabled ? undefined : state === "cheer" ? cheerMs : state === "hot" ? HOT_MS : undefined;
  useEffect(() => {
    if (ms === undefined) return;
    const timer = setTimeout(() => setSpent(state), ms);
    return () => {
      clearTimeout(timer);
      setSpent(undefined);
    };
  }, [state, ms]);
  return ms !== undefined && spent === state;
}
