import { useEffect, useRef, useState, type RefObject } from "react";
import type { MascotState } from "./engine";
import type { Variant } from "./flipbook";

/** As long as the squash in mascots.css takes. */
export const SWAP_MS = 220;

interface Pose {
  state: MascotState;
  variant?: Variant;
}

/**
 * The pose to draw, a moment behind the one asked for: a change is a quick squash (`swapping`),
 * and the drawing changes at the bottom of it. At once where nothing may move.
 */
export function useSwap(host: RefObject<HTMLElement | null>, state: MascotState, variant: Variant | undefined, still: boolean): Pose & { swapping: boolean } {
  const [shown, setShown] = useState<Pose>({ state, variant });
  const [swapping, setSwapping] = useState(false);
  const now = useRef(shown);
  now.current = shown;
  useEffect(() => {
    if (now.current.state === state && now.current.variant === variant) return;
    const change = () => setShown({ state, variant });
    if (still || host.current?.closest("[data-frozen]") || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      change();
      return;
    }
    setSwapping(true);
    const bottom = setTimeout(change, SWAP_MS / 2);
    const end = setTimeout(() => setSwapping(false), SWAP_MS);
    return () => {
      clearTimeout(bottom);
      clearTimeout(end);
      setSwapping(false);
    };
  }, [host, state, variant, still]);
  return still ? { state, variant, swapping: false } : { ...shown, swapping };
}
