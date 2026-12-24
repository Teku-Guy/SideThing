import { useEffect, useMemo, useReducer } from "react";
import { SAMPLE } from "../data/sample";
import type { SampleData } from "../data/types";
import type { Actions } from "./actions";
import { reduce } from "./standin";

/**
 * The data the screens show and the actions that change it, from the stand-in state.
 * `frozen` stops the clock, so a screenshot shows the same moment every time.
 */
/**
 * `?left=5` starts with that many seconds left on the running block, so the end of a block can
 * be watched without waiting 37 minutes. `?pc=off` starts with the PC off.
 */
function startingData(sample: SampleData): SampleData {
  const query = new URLSearchParams(location.search);
  const left = Number(query.get("left") ?? "");
  const timed = Number.isFinite(left) && left > 0 ? { ...sample, pomodoro: { ...sample.pomodoro, leftSec: left } } : sample;
  // `?pc=off` (or `?moment=off`, for compare.mjs) starts with the PC off.
  const powered = query.get("pc") === "off" || query.get("moment") === "off" ? { ...timed, pcOn: false } : timed;
  // `?empty=now` starts with nothing playing, `?empty=deck` with no tiles, `?empty=all` with both.
  const empty = query.get("empty");
  const quiet = empty === "now" || empty === "all" ? { ...powered, media: { ...powered.media, title: "", artist: "", playing: false, positionSec: 0, durationSec: 0 } } : powered;
  return empty === "deck" || empty === "all" ? { ...quiet, deck: { ...quiet.deck, tiles: [] } } : quiet;
}

/** The stand-in's actions, without the two for holds: those need a clock, which App owns. */
export type DataActions = Omit<Actions, "holdStart" | "holdEnd"> & { runHeldTile(id: string): void };

export function useStandIn(frozen: boolean): { data: SampleData; actions: DataActions } {
  const [data, send] = useReducer(reduce, SAMPLE, startingData);

  useEffect(() => {
    if (frozen) return;
    // The time that really passed, not a fixed second: a tab in the background ticks late.
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      send({ type: "tick", seconds: (now - last) / 1000 });
      last = now;
    }, 1000);
    return () => clearInterval(timer);
  }, [frozen]);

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
