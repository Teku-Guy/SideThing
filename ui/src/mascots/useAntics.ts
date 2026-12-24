import { useEffect, useRef, useState } from "react";
import { canAntic, nextAntic, nextGapMs } from "./antics";
import type { MascotState } from "./engine";

/** `?antics=fast` waits only this long between antics, for trying them out. */
const FAST_GAP_MS = 2000;
const isFast = () => new URLSearchParams(location.search).get("antics") === "fast";

/**
 * The antic the buddy is doing right now, or undefined between them. It waits a while, plays
 * one, and waits again, for as long as the state is a calm one. A change of state starts over.
 */
export function useAntics(state: MascotState, enabled: boolean): string | undefined {
  const [playing, setPlaying] = useState<{ name: string; state: MascotState }>();
  const previous = useRef<string | null>(null);
  const active = enabled && canAntic(state);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(play, isFast() ? FAST_GAP_MS : nextGapMs(Math.random));
    };
    const play = () => {
      const antic = nextAntic(previous.current, Math.random, state);
      previous.current = antic.name;
      setPlaying({ name: antic.name, state });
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
  }, [state, active]);
  // Checked against the state too, so an antic never shows for a frame in a state it was not for.
  return active && playing?.state === state ? playing.name : undefined;
}
