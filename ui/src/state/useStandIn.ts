import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { SAMPLE } from "../data/sample";
import type { SampleData } from "../data/types";
import { loadLengths, saveLengths } from "../settings";
import type { Actions } from "./actions";
import { normalise } from "./normalise";
import { isWaiting, play, startPlayback, type Playback } from "./playback";
import { UNDO_MS, undoAfter, withEnd, type Event, type Undo } from "./standin";
import { SERVER_ASK_MS, SERVER_RETRY_MS, browserReading, dateHeaderMs, firstReading, inStep, readingNow, serverReading, type ClockSwitch, type ServerTime, type Stamped } from "./standinClock";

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
 *
 * The time of day comes with the data, as `data.clock`, the way a PC will send it: here it is the
 * browser's clock when that can be believed, and left out when it cannot (`standinClock.ts`).
 * `clock` is what `?clock=` asks for in its place. The ticks are measured with `performance.now()`, and
 * the five seconds of an undo with the system clock, which is good enough for how long something took.
 */
export function useStandIn(frozen: boolean, clock?: ClockSwitch): { data: SampleData; actions: DataActions; undo: Undo["what"] | null } {
  // The browser's clock is followed only when nothing else was asked for.
  const follows = !frozen && clock === undefined;
  const [stamped, setStamped] = useState<Stamped>(() => ({ reading: firstReading(clock, frozen, browserReading(new Date())), at: performance.now() }));
  const stampedNow = useRef(stamped);
  /** The time of day at this moment, for saying when a phase ends. */
  const clockNow = useCallback(() => (frozen ? stampedNow.current.reading : readingNow(stampedNow.current, performance.now())), [frozen]);
  const [{ playback: state, undo }, send] = useReducer(step, SAMPLE, (sample) => {
    const { reading } = stamped;
    // A frozen page keeps the sample's end time and has no lengths of the person's, unless the address asks for a time.
    const playback = startPlayback(sample, new URLSearchParams(location.search), frozen && clock === undefined ? undefined : reading, frozen ? undefined : loadLengths());
    // With no time known, the end time in the sample is not kept either.
    return { playback: reading ? playback : { ...playback, data: withEnd(playback.data, undefined) }, undo: null };
  });
  const undoNow = useRef(undo);
  undoNow.current = undo;
  const { speed } = state;
  // The one door for data: whatever the source, the screens get it through here.
  const data = useMemo(() => normalise(stamped.reading ? { ...state.data, clock: stamped.reading } : state.data), [state.data, stamped.reading]);
  // A faster story ticks more often, so no two of its steps land in one tick.
  const tickMs = isWaiting(state) ? Math.min(WAITING_TICK_MS, 1000 / speed) : 1000 / speed;
  const lastTick = useRef(performance.now());
  /** What the page's server said the time is, asked only while the browser's own clock cannot be believed. */
  const server = useRef<ServerTime | undefined>(undefined);

  /**
   * The time that really passed, not a fixed second: a tab in the background ticks late. It is measured
   * with the clock that cannot be set, so a system clock that jumps (the device's, when it is set) moves nothing.
   */
  const tick = useCallback(() => {
    const monotonic = performance.now();
    if (follows) {
      // Set, moved to another zone, or asleep for a while: the browser's clock is read anew.
      const browser = browserReading(new Date()) ?? serverReading(server.current, monotonic);
      if (!inStep(stampedNow.current, browser, monotonic)) {
        stampedNow.current = { reading: browser, at: monotonic };
        setStamped(stampedNow.current);
        send({ type: "clockSet", clock: browser });
      }
    }
    send({ type: "tick", seconds: (monotonic - lastTick.current) / 1000, now: Date.now(), clock: clockNow() });
    lastTick.current = monotonic;
  }, [follows, clockNow]);

  useEffect(() => {
    if (frozen) return;
    const timer = setInterval(tick, tickMs);
    return () => clearInterval(timer);
  }, [frozen, tick, tickMs]);

  // The Car Thing's clock starts years ago, but the PC that serves this page knows the time: ask it.
  useEffect(() => {
    if (!follows) return;
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const ask = async () => {
      let wait = SERVER_ASK_MS;
      if (!browserReading(new Date())) {
        const asked = performance.now();
        try {
          const answer = await fetch(location.pathname, { method: "HEAD", cache: "no-store" });
          const epochMs = dateHeaderMs(answer.headers.get("date"));
          // The answer was made somewhere between asking and hearing.
          if (epochMs !== undefined) server.current = { epochMs, at: (asked + performance.now()) / 2 };
          else wait = SERVER_RETRY_MS;
        } catch {
          wait = SERVER_RETRY_MS;
        }
      }
      if (!gone) timer = setTimeout(ask, wait);
    };
    void ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [follows]);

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
    return {
      togglePlay: () => send({ type: "togglePlay" }),
      seekBy: (seconds) => send({ type: "seekBy", seconds }),
      nextTrack: () => send({ type: "nextTrack" }),
      previousTrack: () => send({ type: "previousTrack" }),
      volumeBy: (share) => send({ type: "volumeBy", share }),
      startSession: () => startNow({ type: "startSession", now: Date.now(), clock: clockNow() }),
      togglePomodoro: () => startNow({ type: "togglePomodoro", now: Date.now(), clock: clockNow() }),
      skipPhase: () => startNow({ type: "skipPhase", now: Date.now(), clock: clockNow() }),
      // What counts the time that ran catches up first as well.
      askStop: () => startNow({ type: "askStop" }),
      confirmStop: () => startNow({ type: "confirmStop" }),
      cancelStop: () => send({ type: "cancelStop" }),
      dismissTurn: () => send({ type: "dismissTurn" }),
      dismissSummary: () => send({ type: "dismissSummary" }),
      adjustLength: (which, deltaMin) => {
        lengthSet.current = true;
        send({ type: "adjustLength", which, deltaMin });
      },
      usePreset: (id) => {
        lengthSet.current = true;
        send({ type: "usePreset", id });
      },
      undoTimer: () => {
        const last = undoNow.current;
        if (last) startNow({ type: "restoreTimer", pomodoro: last.pomodoro, now: Date.now(), clock: clockNow() });
      },
      runTile: (id) => startNow({ type: "runTile", id }),
      runHeldTile: (id) => startNow({ type: "runHeldTile", id }),
      showDeckPage: (index) => send({ type: "showDeckPage", index }),
    };
  }, [frozen, tick, clockNow]);

  return { data, actions, undo: undo?.what ?? null };
}
