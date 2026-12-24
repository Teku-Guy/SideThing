import { useEffect, useMemo, useReducer } from "react";
import { SAMPLE } from "../data/sample";
import type { SampleData } from "../data/types";
import type { Actions } from "./actions";
import { play, startPlayback } from "./playback";

/** The stand-in's actions, without the ones App answers itself: holds need a clock, and scrubbing is about the dial. */
export type DataActions = Omit<Actions, "holdStart" | "holdEnd" | "scrubStart"> & { runHeldTile(id: string): void };

/**
 * The data the screens show and the actions that change it, from the stand-in state.
 * `frozen` stops the clock, so a screenshot shows the same moment every time. The switches in
 * the address, such as `?scene=music`, are listed at `startPlayback`.
 */
export function useStandIn(frozen: boolean): { data: SampleData; actions: DataActions } {
  const [{ data, speed }, send] = useReducer(play, SAMPLE, (sample) => startPlayback(sample, new URLSearchParams(location.search)));

  useEffect(() => {
    if (frozen) return;
    // The time that really passed, not a fixed second: a tab in the background ticks late.
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      send({ type: "tick", seconds: (now - last) / 1000 });
      last = now;
      // A faster story ticks more often, so no two of its steps land in one tick.
    }, 1000 / speed);
    return () => clearInterval(timer);
  }, [frozen, speed]);

  const actions = useMemo<DataActions>(
    () => ({
      togglePlay: () => send({ type: "togglePlay" }),
      seekBy: (seconds) => send({ type: "seekBy", seconds }),
      nextTrack: () => send({ type: "nextTrack" }),
      previousTrack: () => send({ type: "previousTrack" }),
      volumeBy: (share) => send({ type: "volumeBy", share }),
      togglePomodoro: () => send({ type: "togglePomodoro" }),
      skipBlock: () => send({ type: "skipBlock" }),
      resetBlock: () => send({ type: "resetBlock" }),
      runTile: (id) => send({ type: "runTile", id }),
      runHeldTile: (id) => send({ type: "runHeldTile", id }),
      showDeckPage: (index) => send({ type: "showDeckPage", index }),
    }),
    [],
  );

  return { data, actions };
}
