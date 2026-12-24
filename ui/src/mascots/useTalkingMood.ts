import { useEffect, useState } from "react";
import type { MascotState } from "./engine";

/** How long it stays awake after its last word. */
const AFTER_MS = 2000;

/** The mood to draw while a line is up: nobody talks in their sleep, so a nap waits until after. */
export function useTalkingMood(mood: MascotState, says: string | null | undefined): MascotState {
  const speaking = Boolean(says);
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (speaking) {
      setAwake(true);
      return;
    }
    const timer = setTimeout(() => setAwake(false), AFTER_MS);
    return () => clearTimeout(timer);
  }, [speaking]);
  return mood === "nap" && (speaking || awake) ? "idle" : mood;
}
