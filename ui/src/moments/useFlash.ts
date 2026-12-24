import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Something that shows for a short while after each nudge, and hides again once the nudges
 * stop: the volume overlay while the dial turns. Returns whether it shows now, and the nudge.
 */
export function useFlash(ms: number): [boolean, () => void] {
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const nudge = useCallback(() => {
    setShown(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(false), ms);
  }, [ms]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [shown, nudge];
}
