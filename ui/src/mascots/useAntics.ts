import { useEffect, useRef, useState } from "react";
import { canAntic, nextAntic, nextGapMs } from "./antics";
import type { MascotState } from "./engine";
import type { MascotId } from "./families";

/** `?antics=fast` waits only this long between antics, for trying them out. */
const FAST_GAP_MS = 2000;
const isFast = () => new URLSearchParams(location.search).get("antics") === "fast";

/** A walk shorter than this, in pixels, is only a shuffle: something else is done instead. */
const WALK_MIN = 14;

export interface Playing {
  name: string;
  /** How far a walk goes, in pixels, where there is less room than usual. */
  walk?: number;
}

/**
 * The antic the buddy is doing right now, or undefined between them. It waits a while, plays
 * one, and waits again, for as long as the state is one with antics. A change of state starts
 * over, and so does a change of `touch`, a count of the touches it answered: that ends the antic
 * at once, because a touch comes first. `walkRoom` says how many pixels are free for a walk and is
 * asked just before one.
 */
export function useAntics(kind: MascotId, state: MascotState, enabled: boolean, touch: number, walkRoom?: () => number): Playing | undefined {
  const [playing, setPlaying] = useState<Playing & { state: MascotState; touch: number }>();
  const room = useRef(walkRoom);
  room.current = walkRoom;
  const previous = useRef<string | null>(null);
  const active = enabled && canAntic(state);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(play, isFast() ? FAST_GAP_MS : nextGapMs(Math.random));
    };
    const play = () => {
      let antic = nextAntic(previous.current, Math.random, state, kind);
      const walk = antic.name === "walk" ? room.current?.() : undefined;
      if (walk !== undefined && walk < WALK_MIN) antic = nextAntic("walk", Math.random, state, kind);
      previous.current = antic.name;
      setPlaying({ name: antic.name, walk: antic.name === "walk" ? walk : undefined, state, touch });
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
  return active && playing?.state === state && playing.touch === touch ? playing : undefined;
}
