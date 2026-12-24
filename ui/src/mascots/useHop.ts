import { useEffect, useState } from "react";

/** As long as the jump in mascots.css takes. */
const HOP_MS = 600;

/**
 * Turns "hop" into jumps that always play. `hop` asks for one each time it turns true or, as a
 * count, each time it changes, and `taps` each time it changes. `touch` counts the jumps so far.
 * `name` is the jump on now: it goes back and forth between two names, because a new name is what
 * makes the browser start a jump over.
 */
export function useHop(hop: boolean | number, taps: number): { touch: number; name: "once" | "again" | undefined } {
  const [seen, setSeen] = useState({ hop, taps });
  // One already asked for as it appears is played. A count is only where the counting starts.
  const [touch, setTouch] = useState(hop === true ? 1 : 0);
  const [over, setOver] = useState(0);
  if (seen.hop !== hop || seen.taps !== taps) {
    setSeen({ hop, taps });
    // Both at once is one touch.
    if (seen.taps !== taps || hop) setTouch(touch + 1);
  }
  useEffect(() => {
    if (touch === 0) return;
    const timer = setTimeout(() => setOver(touch), HOP_MS);
    return () => clearTimeout(timer);
  }, [touch]);
  return { touch, name: touch === over ? undefined : touch % 2 ? "once" : "again" };
}
