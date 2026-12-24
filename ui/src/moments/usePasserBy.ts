import { useEffect, useRef, useState } from "react";
import { CROSS_MS, nextPasser, nextPasserGapMs, type Passer, type Side } from "../mascots/home";

/** `?home=fast` waits only this long between passers-by, for trying them out. */
const FAST_GAP_MS = 3000;
const isFast = () => new URLSearchParams(location.search).get("home") === "fast";

/**
 * The small thing crossing the room right now, and the side of the buddy it is on, or null
 * between them. `watch` starts on the side it comes from and changes over halfway. Never one
 * when `enabled` is false or for someone who has asked for less motion.
 */
export function usePasserBy(enabled: boolean, night: boolean): (Passer & { watch: Side }) | null {
  const [passing, setPassing] = useState<(Passer & { watch: Side }) | null>(null);
  // Read when the next one sets out, so nightfall does not cut one off halfway.
  const nightNow = useRef(night);
  nightNow.current = night;
  useEffect(() => {
    if (!enabled || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(setOut, isFast() ? FAST_GAP_MS : nextPasserGapMs(Math.random));
    };
    const setOut = () => {
      const passer = nextPasser(nightNow.current, Math.random);
      setPassing({ ...passer, watch: passer.from });
      timer = setTimeout(() => {
        setPassing({ ...passer, watch: passer.from === "left" ? "right" : "left" });
        timer = setTimeout(() => {
          setPassing(null);
          wait();
        }, CROSS_MS / 2);
      }, CROSS_MS / 2);
    };
    wait();
    return () => {
      clearTimeout(timer);
      setPassing(null);
    };
  }, [enabled]);
  return passing;
}
