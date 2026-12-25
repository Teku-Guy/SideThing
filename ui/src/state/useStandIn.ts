import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { SAMPLE } from "../data/sample";
import type { SampleData } from "../data/types";
import { loadLengths, saveLengths } from "../settings";
import type { Actions } from "./actions";
import { normalise } from "./normalise";
import { isWaiting, play, startPlayback, type Playback } from "./playback";
import { UNDO_MS, undoAfter, type Event, type Undo } from "./standin";

/** While a tile waits for its answer the clock ticks this often, so the answer is not late. */
const WAITING_TICK_MS = 200;

/** The stand-in's actions, without the ones App answers itself: holds need a clock, and scrubbing and an open length are about the dial. */
export type DataActions = Omit<Actions, "holdStart" | "holdEnd" | "scrubStart" | "openLength"> & {
  runHeldTile(id: string): void;
  /** Puts the timer back to what it was before the last skip. Does nothing once `undo` is null. */
  undoTimer(): void;
};

/** The playback, and what Back can still undo in it. */
interface Held {
  playback: Playback;
  undo: Undo | null;
}

function step({ playback, undo }: Held, event: Event): Held {
  return { playback: play(playback, event), undo: undoAfter(undo, event, playback.data) };
}

/**
 * The data the screens show, always complete and valid (`normalise`), and the actions that change
 * it, from the stand-in state.
 * `frozen` stops the clock, so a screenshot shows the same moment every time. The switches in
 * the address, such as `?scene=music`, are listed at `startPlayback`.
 * `undo` says what `actions.undoTimer()` would undo, for five seconds after a skip.
 * The two lengths of the timer are kept in the browser. Nothing about a session ever is.
 */
export function useStandIn(frozen: boolean): { data: SampleData; actions: DataActions; undo: Undo["what"] | null } {
  const [{ playback: state, undo }, send] = useReducer(step, SAMPLE, (sample) => ({
    playback: startPlayback(sample, new URLSearchParams(location.search), frozen ? undefined : Date.now(), loadLengths()),
    undo: null,
  }));
  const undoNow = useRef(undo);
  undoNow.current = undo;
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

  // The five seconds end on time, not at the next tick.
  useEffect(() => {
    if (frozen || !undo) return;
    const timer = setTimeout(tick, Math.max(0, undo.at + UNDO_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [frozen, undo, tick]);

  // Saved only after the person set one: a scene or the story has lengths of its own.
  const lengthSet = useRef(false);
  const { workMin, breakMin } = state.data.pomodoro;
  useEffect(() => {
    if (lengthSet.current) saveLengths({ workMin, breakMin });
    lengthSet.current = false;
  }, [workMin, breakMin]);

  const actions = useMemo<DataActions>(() => {
    // What starts something catches up first, or the time since the last tick would count for it too.
    const startNow = (event: Event) => {
      if (!frozen) tick();
      send(event);
    };
    const adjustLength: DataActions["adjustLength"] = (which, deltaMin) => {
      lengthSet.current = true;
      send({ type: "adjustLength", which, deltaMin });
    };
    const skipPhase = () => startNow({ type: "skipPhase", now: Date.now() });
    // What counts the time that ran catches up first as well.
    const askStop = () => startNow({ type: "askStop" });
    return {
      togglePlay: () => send({ type: "togglePlay" }),
      seekBy: (seconds) => send({ type: "seekBy", seconds }),
      nextTrack: () => send({ type: "nextTrack" }),
      previousTrack: () => send({ type: "previousTrack" }),
      volumeBy: (share) => send({ type: "volumeBy", share }),
      startSession: () => startNow({ type: "startSession", now: Date.now() }),
      togglePomodoro: () => startNow({ type: "togglePomodoro", now: Date.now() }),
      skipPhase,
      askStop,
      confirmStop: () => startNow({ type: "confirmStop" }),
      cancelStop: () => send({ type: "cancelStop" }),
      dismissTurn: () => send({ type: "dismissTurn" }),
      dismissSummary: () => send({ type: "dismissSummary" }),
      adjustLength,
      skipBlock: skipPhase,
      resetBlock: askStop,
      adjustBlockMinutes: (deltaMin) => adjustLength("work", deltaMin),
      undoTimer: () => {
        const last = undoNow.current;
        if (last) startNow({ type: "restoreTimer", pomodoro: last.pomodoro, now: Date.now() });
      },
      runTile: (id) => startNow({ type: "runTile", id }),
      runHeldTile: (id) => startNow({ type: "runHeldTile", id }),
      showDeckPage: (index) => send({ type: "showDeckPage", index }),
    };
  }, [frozen, tick]);

  return { data, actions, undo: undo?.what ?? null };
}
