import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { SAMPLE } from "../data/sample";
import type { SampleData } from "../data/types";
import type { Actions } from "./actions";
import { normalise } from "./normalise";
import { isWaiting, play, startPlayback } from "./playback";
import type { Event } from "./standin";

/** While a tile waits for its answer the clock ticks this often, so the answer is not late. */
const WAITING_TICK_MS = 200;

/** The stand-in's actions, without the ones App answers itself: holds need a clock, and scrubbing is about the dial. */
export type DataActions = Omit<Actions, "holdStart" | "holdEnd" | "scrubStart"> & { runHeldTile(id: string): void };

/**
 * The data the screens show, always complete and valid (`normalise`), and the actions that change
 * it, from the stand-in state.
 * `frozen` stops the clock, so a screenshot shows the same moment every time. The switches in
 * the address, such as `?scene=music`, are listed at `startPlayback`.
 */
export function useStandIn(frozen: boolean): { data: SampleData; actions: DataActions } {
  const [state, send] = useReducer(play, SAMPLE, (sample) =>
    startPlayback(sample, new URLSearchParams(location.search), frozen ? undefined : Date.now()),
  );
  const { speed } = state;
  // The one door for data: whatever the source, the screens get it through here.
  const data = useMemo(() => normalise(state.data), [state.data]);
  // A faster story ticks more often, so no two of its steps land in one tick.
  const tickMs = isWaiting(state) ? Math.min(WAITING_TICK_MS, 1000 / speed) : 1000 / speed;
  const lastTick = useRef(Date.now());

  /** The time that really passed, not a fixed second: a tab in the background ticks late. */
  const tick = useCallback(() => {
    const now = Date.now();
    send({ type: "tick", seconds: (now - lastTick.current) / 1000, now });
    lastTick.current = now;
  }, []);

  useEffect(() => {
    if (frozen) return;
    const timer = setInterval(tick, tickMs);
    return () => clearInterval(timer);
  }, [frozen, tick, tickMs]);

  const actions = useMemo<DataActions>(() => {
    // What starts something catches up first, or the time since the last tick would count for it too.
    const startNow = (event: Event) => {
      if (!frozen) tick();
      send(event);
    };
    return {
      togglePlay: () => send({ type: "togglePlay" }),
      seekBy: (seconds) => send({ type: "seekBy", seconds }),
      nextTrack: () => send({ type: "nextTrack" }),
      previousTrack: () => send({ type: "previousTrack" }),
      volumeBy: (share) => send({ type: "volumeBy", share }),
      togglePomodoro: () => startNow({ type: "togglePomodoro", now: Date.now() }),
      skipBlock: () => startNow({ type: "skipBlock", now: Date.now() }),
      resetBlock: () => send({ type: "resetBlock" }),
      adjustBlockMinutes: (deltaMin) => send({ type: "adjustBlockMinutes", deltaMin }),
      stopTimer: () => send({ type: "stopTimer" }),
      runTile: (id) => startNow({ type: "runTile", id }),
      runHeldTile: (id) => startNow({ type: "runHeldTile", id }),
      showDeckPage: (index) => send({ type: "showDeckPage", index }),
    };
  }, [frozen, tick]);

  return { data, actions };
}
