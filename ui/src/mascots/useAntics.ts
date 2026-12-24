import { useEffect, useRef, useState } from "react";
import { canAntic, nextAntic, nextGapMs } from "./antics";
import type { MascotState } from "./engine";
import type { MascotId } from "./families";

/** `?antics=fast` waits only this long between antics, for trying them out. */
const FAST_GAP_MS = 2000;
const isFast = () => new URLSearchParams(location.search).get("antics") === "fast";

/**
 * The antic the buddy is doing right now, or undefined between them. It waits a while, plays
 * one, and waits again, for as long as the state is one with antics. A change of state starts
 * over, and so does a change of `touch`, a count of the touches it answered: that ends the antic
 * at once, because a touch comes first.
 */
export function useAntics(kind: MascotId, state: MascotState, enabled: boolean, touch: number): string | undefined {
  const [playing, setPlaying] = useState<{ name: string; state: MascotState; touch: number }>();
  const previous = useRef<string | null>(null);
  const active = enabled && canAntic(state);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(play, isFast() ? FAST_GAP_MS : nextGapMs(Math.random));
    };
    const play = () => {
      const antic = nextAntic(previous.current, Math.random, state, kind);
      previous.current = antic.name;
      setPlaying({ name: antic.name, state, touch });
      timer = setTimeout(() => {
        setPlaying(undefined);
        wait();
      }, antic.ms);
    };
    wait();
    return () => {
      clearTimeout(timer);
      setPlaying(undefined);
    };
  }, [kind, state, active, touch]);
  // Checked against both too, so an antic never shows for a frame in a state it was not for, or over a touch.
  return active && playing?.state === state && playing.touch === touch ? playing.name : undefined;
}
