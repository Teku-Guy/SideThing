import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SampleData } from "../data/types";
import type { MascotState } from "../mascots/engine";
import { AWAKE_MS, moodOf, restlessness } from "../mascots/mood";
import { PET_LINES, sayAbout } from "../mascots/says";
import { useFlash } from "../moments/useFlash";

/** How long a line the buddy says stays up. */
const SAY_MS = 4500;
/** How long the buddy leans after the dial turns. */
const LEAN_MS = 400;
/** How often it is asked whether the buddy should sleep or stir. */
const REST_CHECK_MS = 500;
const INPUTS = ["keydown", "wheel", "pointerdown"] as const;

/**
 * Whether a buddy left alone is awake, asleep or stirring, as `restlessness` decides. `awakeMs` is
 * how long it stays awake after a touch. `onWake` is called when an input wakes it.
 *
 * It must be called before `useIdle` in the same component: that one stops the touch that wakes the
 * always-on display, and the buddy has to hear it first.
 */
function useRest(mood: MascotState, awakeMs: number, frozen: boolean, onWake: () => void) {
  const [rest, setRest] = useState<ReturnType<typeof restlessness>>("awake");
  const now = useRef({ rest, mood, input: Date.now(), stir: -Infinity });
  now.current.mood = mood;

  const look = useCallback(() => {
    const at = now.current;
    const time = Date.now();
    const next = restlessness(at.mood, time - at.input, time - at.stir, awakeMs);
    if (next === "stir" && at.rest !== "stir") at.stir = time;
    at.rest = next;
    setRest(next);
  }, [awakeMs]);

  // At once when the mood changes, so a buddy that was listening does not blink awake before it naps.
  useLayoutEffect(() => {
    if (!frozen) look();
  }, [mood, frozen, look]);

  useEffect(() => {
    if (frozen) return;
    const timer = setInterval(look, REST_CHECK_MS);
    const onInput = () => {
      const slept = now.current.rest !== "awake";
      now.current.input = Date.now();
      now.current.stir = -Infinity;
      look();
      if (slept) onWake();
    };
    for (const name of INPUTS) addEventListener(name, onInput, { capture: true, passive: true });
    return () => {
      clearInterval(timer);
      for (const name of INPUTS) removeEventListener(name, onInput, { capture: true });
    };
  }, [frozen, look, onWake]);

  return rest;
}

/** The buddy, wherever it is drawn: its mood, whether it sleeps, its hops, how it leans and what it says. */
export function useBuddy(on: {
  data: SampleData;
  frozen: boolean;
  /** How long it stays awake after a touch, in place of the usual few minutes. */
  drowsyMs: number | undefined;
  /** The address asks for a line to be kept on screen. */
  keepSaying: boolean;
}) {
  const { data, frozen } = on;
  // A count, not a yes or no: a second wake or pat during a hop makes it hop again.
  const [hops, setHops] = useState(0);
  const hop = useCallback(() => setHops((count) => count + 1), []);
  const feeling = moodOf(data);
  const rest = useRest(feeling, on.drowsyMs ?? AWAKE_MS, frozen, hop);
  // With nothing going on the mood itself is a nap, and then it is the rest that says when.
  // A frozen page shows the mood as it is.
  const calm = feeling === "idle" || feeling === "nap";
  const mood: MascotState = frozen || !calm ? feeling : rest === "nap" ? "nap" : "idle";

  const [saying, say] = useFlash(SAY_MS);
  const [line, setLine] = useState<string | null>(null);
  const heard = useRef(data);
  const spokenWhile = useRef("");
  useEffect(() => {
    const next = sayAbout(heard.current, data);
    heard.current = data;
    // What the timer is doing. A line said before it changed was about something that is over:
    // "Let's focus" must not hang over a break the person skipped to.
    const doing = `${data.pomodoro.state} ${data.pomodoro.phase}`;
    if (next) {
      setLine(next);
      spokenWhile.current = doing;
      say();
    } else if (spokenWhile.current !== doing) {
      spokenWhile.current = doing;
      setLine(null);
    }
  }, [data, say]);

  // It leans the way the dial last turned, for a moment.
  const [leaning, startLean] = useFlash(LEAN_MS);
  const [leanWay, setLeanWay] = useState<"left" | "right">("right");

  const pets = useRef(0);
  return {
    mood,
    hops,
    says: on.keepSaying ? "5 minutes left" : saying ? line : null,
    lean: leaning ? leanWay : undefined,
    leanWith: (steps: number) => {
      setLeanWay(steps > 0 ? "right" : "left");
      startLean();
    },
    /** A tap on the big buddy in its home: it hops and says the next of its friendly lines. */
    pet: () => {
      setLine(PET_LINES[pets.current++ % PET_LINES.length] ?? null);
      say();
      hop();
    },
  };
}
