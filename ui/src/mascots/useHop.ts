import { useEffect, useState } from "react";

/** What a touch can set off, and for how long. Each is a jump, a giggle or a puff of the chest in mascots.css. */
const TOUCH_MS = { once: 600, again: 600, giggle: 800, proud: 900 } as const;
export type Touch = keyof typeof TOUCH_MS;

/**
 * Turns touches into movement that always plays. `hop` asks for a jump each time it turns true or,
 * as a count, each time it changes. `taps` asks for something each time it changes: a jump, a
 * giggle and a proud little stretch by turns, so stroking it is not the same thing over and over.
 * `touch` counts them so far. `name` is the one on now. A jump goes back and forth between two
 * names, because a new name is what makes the browser start it over.
 */
export function useHop(hop: boolean | number, taps: number): { touch: number; name: Touch | undefined } {
  const [seen, setSeen] = useState({ hop, taps });
  // One already asked for as it appears is played. A count is only where the counting starts.
  const [last, setLast] = useState<{ touch: number; name: Touch }>({ touch: hop === true ? 1 : 0, name: "once" });
  const [over, setOver] = useState(0);
  if (seen.hop !== hop || seen.taps !== taps) {
    setSeen({ hop, taps });
    const jump = last.name === "once" ? "again" : "once";
    // Both at once is one touch.
    if (seen.taps !== taps) setLast({ touch: last.touch + 1, name: ([jump, "giggle", "proud"] as const)[Math.max(0, taps - 1) % 3]! });
    else if (hop) setLast({ touch: last.touch + 1, name: jump });
  }
  const { touch, name } = last;
  useEffect(() => {
    if (touch === 0) return;
    const timer = setTimeout(() => setOver(touch), TOUCH_MS[name]);
    return () => clearTimeout(timer);
  }, [touch, name]);
  return { touch, name: touch === over ? undefined : name };
}
