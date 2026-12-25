import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { SAMPLE } from "../data/sample";
import type { SampleData } from "../data/types";
import { loadLengths, saveLengths } from "../settings";
import type { Actions } from "./actions";
import { normalise } from "./normalise";
import { dayOf, readTally, restoredSession, SESSION_KEY, sessionMark, sessionText, TALLY_KEY, tallyOn, tallyText, worked } from "./kept";
import { isPlain, isWaiting, play, startPlayback, type Playback } from "./playback";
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

/** What is saved under a name in the browser, or null: storage can be off. */
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Saves a text under a name, or takes it away when there is none. Storage can be off or full: then nothing is kept. */
function store(key: string, text: string | null): void {
  try {
    if (text === null) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
  } catch {
    // What is not kept is counted again from nothing.
  }
}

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
 * The two lengths of the timer are kept in the browser, and so are the session that runs and the
 * work done by day (`kept.ts`), unless the page is frozen or the address poses the timer.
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
  // The person's own timer is kept: its session goes on after the page loads again, and its work is counted by day.
  const [keeps] = useState(() => !frozen && isPlain(new URLSearchParams(location.search)));
  const [restored] = useState(() => (keeps ? restoredSession(stored(SESSION_KEY), Date.now()) : null));
  const [tally, setTally] = useState(() => (keeps ? readTally(stored(TALLY_KEY)) : null));
  const [{ playback: state, undo }, send] = useReducer(step, SAMPLE, (sample) => {
    const { reading } = stamped;
    // A frozen page keeps the sample's end time and has no lengths of the person's, unless the address asks for a time.
    const playback = startPlayback(sample, new URLSearchParams(location.search), frozen && clock === undefined ? undefined : reading, frozen ? undefined : loadLengths(), restored?.timer);
    // With no time known, the end time in the sample is not kept either.
    return { playback: reading ? playback : { ...playback, data: withEnd(playback.data, undefined) }, undo: null };
  });
  const undoNow = useRef(undo);
  undoNow.current = undo;
  const { speed } = state;
  // The one door for data: whatever the source, the screens get it through here.
  const day = dayOf(stamped.reading);
  const shownTally = useMemo(() => (tally ? tallyOn(tally, day) : undefined), [tally, day]);
  const data = useMemo(() => {
    const timed = stamped.reading ? { ...state.data, clock: stamped.reading } : state.data;
    return normalise(shownTally ? { ...timed, pomodoro: { ...timed.pomodoro, tally: shownTally } } : timed);
  }, [state.data, stamped.reading, shownTally]);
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

  // The session is saved when it changes and every few seconds while it runs, and taken away when it ends.
  const mark = keeps ? sessionMark(state.data.pomodoro) : null;
  const timerNow = useRef(state.data.pomodoro);
  timerNow.current = state.data.pomodoro;
  useEffect(() => {
    if (mark !== null) store(SESSION_KEY, sessionText(timerNow.current, Date.now()));
  }, [mark]);

  // Work is counted as it is done, so that a session nobody stops still counts. Whole minutes and rounds reach the store.
  const counted = useRef(restored?.was ?? { focusedSec: 0, roundsDone: 0 });
  const { focusedSec, roundsDone, state: timerState, summary } = state.data.pomodoro;
  const doneRounds = timerState === "summary" && summary ? summary.rounds : roundsDone;
  const doneMin = Math.floor((timerState === "summary" && summary ? summary.focusedSec : focusedSec) / 60);
  useEffect(() => {
    if (!keeps) return;
    const now = timerNow.current;
    // After Stop the timer is at its setup, with nothing in it. Only there does a session begin, so only there the count begins again.
    if (now.state === "setup") {
      counted.current = { focusedSec: 0, roundsDone: 0 };
    }
    const was = counted.current;
    const total = now.state === "summary" && now.summary ? now.summary.focusedSec : now.focusedSec;
    // Back can put a skip back, and then the session has a little less in it: nothing is taken off, and nothing counts twice.
    const [sec, rounds] = now.state === "setup" ? [0, 0] : [Math.max(0, total - was.focusedSec), Math.max(0, doneRounds - was.roundsDone)];
    counted.current = { focusedSec: Math.max(was.focusedSec, now.state === "setup" ? 0 : total), roundsDone: Math.max(was.roundsDone, now.state === "setup" ? 0 : doneRounds) };
    setTally((before) => {
      const next = worked(before ?? readTally(null), day, rounds, sec);
      if (next !== before) store(TALLY_KEY, tallyText(next));
      return next;
    });
  }, [keeps, doneRounds, doneMin, timerState, day]);

  // Saved only after the person set one: a scene or the story has lengths of its own.
  const lengthSet = useRef(false);
  const { workMin, breakMin, kind } = state.data.pomodoro;
  useEffect(() => {
    if (lengthSet.current) saveLengths({ workMin, breakMin, kind });
    lengthSet.current = false;
  }, [workMin, breakMin, kind]);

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
