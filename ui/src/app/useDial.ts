import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { TimerNotice } from "../data/pomodoro";
import type { Deck, Phase } from "../data/types";
import { inSetup, pressMoved, restMs, START_INDEX, startFocus, stepFocus, type Focus, type FocusEvent, type Surface } from "../focus";
import { HOLD_MS } from "../input";
import { useFlash } from "../moments/useFlash";
import { useHold } from "../moments/useHold";
import type { Actions } from "../state/actions";
import type { DataActions } from "../state/useStandIn";

/**
 * For this long after the timer shows something over the screens, a press or touch was meant for what
 * was there before it. It is judged by when the press began, so a slow one does not slip through. A
 * changeover comes unasked and gets longer than what a press has just brought up.
 */
export const NOTICE_GRACE_MS: Readonly<Record<TimerNotice, number>> = { turn: 800, stop: 400, summary: 400 };
/** A press this soon after one that changed what a press means is the second half of a double press, and does nothing. */
export const DOUBLE_PRESS_MS = 400;
/**
 * Presses of the dial that are for the music are counted until this long has passed without another:
 * one plays or pauses, two go to the next track, three or more to the one before. So a single press
 * waits this long before it acts.
 */
export const PRESS_COUNT_MS = 350;
/** For this long after a short press on a tile that needs a hold, the screen can say so. */
const TOO_SHORT_MS = 1000;

/**
 * The dial and what it does to the screen in front. What each input means is decided in focus.ts.
 * This keeps the state, carries out the answers, and runs the clocks: the wait before a highlight
 * goes, the hold on a tile, and the pause before what the timer shows over the screens listens.
 */
export function useDial(on: {
  surface: Surface;
  deck: Deck;
  /** Names everything that is in front. A press of the dial is spent once this changes. */
  front: string;
  /** The always-on display is up, so no tile can be held. */
  asleep: boolean;
  /** What the hint says that Back undoes, if anything. */
  undo: "skip" | null;
  frozen: boolean;
  /** What the address asks to start with. */
  start: { index: number | null; scrubbing: boolean; setting: Phase | null; preset: number | null };
  dataActions: DataActions;
  onVolume: () => void;
  /** The dial played or paused the music. */
  onPlayToggled: () => void;
  onOpenSettings: () => void;
}) {
  const { surface, deck, frozen, dataActions } = on;

  // A held-only tile runs when its hold is confirmed. It can be held only while the Deck is in
  // front with nothing over it and the tile is where it was. The hold ends when this answer changes.
  const frontFor = (id: string) => {
    const place = deck.tiles.findIndex((tile) => tile.id === id && tile.hold);
    const deckInFront = surface.screen === "deck" && surface.pcOn && !surface.covered && !surface.notice && !on.asleep;
    return deckInFront && place >= 0 ? `page ${deck.page}, tile ${place}` : null;
  };
  const hold = useHold((id) => dataActions.runHeldTile(id), frontFor);
  // What the dial does with an input is worked out just below.
  const dialNow = useRef<(event: FocusEvent) => void>(() => {});
  // When a press last changed what a press means, and when a phase was last skipped.
  const movedAt = useRef(-Infinity);
  const skippedAt = useRef(-Infinity);
  // When something the timer showed was last put away.
  const closedAt = useRef(-Infinity);
  const actions = useMemo<Actions>(() => {
    // By touch and by the dial: the second tap of a double tap must not skip another phase.
    const skipPhase = () => {
      const now = Date.now();
      if (now - skippedAt.current < DOUBLE_PRESS_MS) return;
      skippedAt.current = movedAt.current = now;
      dataActions.skipPhase();
    };
    // The second tap of a double tap would fall on whatever was behind it, see below.
    const closes = (act: () => void) => () => {
      closedAt.current = movedAt.current = Date.now();
      act();
    };
    return {
      ...dataActions,
      dismissTurn: closes(dataActions.dismissTurn),
      dismissSummary: closes(dataActions.dismissSummary),
      confirmStop: closes(dataActions.confirmStop),
      cancelStop: closes(dataActions.cancelStop),
      skipPhase,
      openLength: (which) => dialNow.current({ type: "tapLength", which }),
      usePreset: (id) => dialNow.current({ type: "tapPreset", id }),
      holdStart: hold.startByPointer,
      holdEnd: hold.end,
      scrubStart: () => dialNow.current({ type: "tapBar" }),
    };
  }, [dataActions, hold.startByPointer, hold.end]);
  // This press of the dial went to holding a tile. Whatever becomes of the hold, it is then
  // neither a press nor a hold of anything else, such as the screen that came up meanwhile.
  const pressHeldTile = useRef(false);

  // The presses for the music that are still being counted, and the clock that ends the count.
  const musicPresses = useRef<{ count: number; timer: ReturnType<typeof setTimeout> | null }>({ count: 0, timer: null });
  // What the count does when it ends, as it is in the newest draw.
  const playCounted = useRef<(count: number) => void>(() => {});
  playCounted.current = (count) => {
    if (count >= 3) actions.previousTrack();
    else if (count === 2) actions.nextTrack();
    else {
      actions.togglePlay();
      on.onPlayToggled();
    }
  };
  useEffect(() => () => {
    const { timer } = musicPresses.current;
    if (timer !== null) clearTimeout(timer);
  }, []);

  const [focus, setFocus] = useState(() => startFocus(surface, on.start));
  // Several steps can arrive before the screen redraws, and each must step from the one before it.
  const focusNow = useRef(focus);
  const dial = (event: FocusEvent) => {
    const { state, result } = stepFocus(surface, focusNow.current, event);
    if (event.type === "press" && pressMoved(surface, focusNow.current, state, result)) movedAt.current = Date.now();
    focusNow.current = state;
    setFocus(state);
    switch (result.do) {
      case "volumeBy":
        actions.volumeBy(result.share);
        on.onVolume();
        break;
      case "seekBy":
        actions.seekBy(result.seconds);
        break;
      case "togglePlay": {
        // One press, two or three: nobody knows until no more come.
        const presses = musicPresses.current;
        if (presses.timer !== null) clearTimeout(presses.timer);
        presses.count += 1;
        presses.timer = setTimeout(() => {
          const { count } = presses;
          presses.count = 0;
          presses.timer = null;
          playCounted.current(count);
        }, PRESS_COUNT_MS);
        break;
      }
      case "togglePomodoro":
        actions.togglePomodoro();
        break;
      case "startSession":
        actions.startSession();
        break;
      case "dismissTurn":
        actions.dismissTurn();
        break;
      case "dismissSummary":
        actions.dismissSummary();
        break;
      case "confirmStop":
        actions.confirmStop();
        break;
      case "cancelStop":
        actions.cancelStop();
        break;
      case "undoTimer":
        dataActions.undoTimer();
        break;
      case "adjustLength":
        actions.adjustLength(result.which, result.deltaMin);
        break;
      case "usePreset":
        dataActions.usePreset(result.id);
        break;
      case "activate":
        ({ toggle: actions.togglePomodoro, skip: actions.skipPhase, stop: actions.askStop })[result.control]();
        break;
      case "runTile": {
        const tile = deck.tiles[result.index];
        if (tile) actions.runTile(tile.id);
        break;
      }
      case "holdStart": {
        const tile = deck.tiles[result.index];
        if (!tile) break;
        pressHeldTile.current = true;
        hold.startByDial(tile.id);
        break;
      }
      case "holdEnd":
        actions.holdEnd();
        break;
      case "openSettings":
        on.onOpenSettings();
        break;
      case "nothing":
        break;
      default:
        // A new answer from focus.ts that nobody carries out is a type error here.
        result satisfies never;
    }
  };
  dialNow.current = dial;

  // A highlight, or scrubbing, goes when the dial is left alone. Each dial input makes a new state,
  // so each starts the wait again. A frozen page keeps what it was asked to show.
  useEffect(() => {
    const rest = frozen ? null : restMs(focus, surface.notice);
    if (rest === null) return;
    const timer = setTimeout(() => dialNow.current({ type: "timeout" }), rest);
    return () => clearTimeout(timer);
  }, [focus, frozen, surface.notice]);

  const front = [surface.screen, deck.page, surface.pcOn, surface.hasTrack, surface.notice, surface.covered, inSetup(surface)].join();
  const inFront = useRef({ front, count: surface.tiles.length });
  useEffect(() => {
    const before = inFront.current;
    inFront.current = { front, count: surface.tiles.length };
    if (before.front !== front) dialNow.current({ type: "screenChange" });
    else if (before.count !== surface.tiles.length) dialNow.current({ type: "countChanged" });
  }, [front, surface.tiles.length]);

  // Capturing, so it comes before the control's own answer: a touch on the track bar takes the
  // highlight away here and then hands the dial the track.
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-stage] button")) dialNow.current({ type: "touch" });
    };
    addEventListener("pointerdown", onDown, { capture: true });
    return () => removeEventListener("pointerdown", onDown, { capture: true });
  }, []);

  // Before the page's own answer to a click: one that follows too soon on what was put away does nothing.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (Date.now() - closedAt.current >= DOUBLE_PRESS_MS) return;
      event.stopPropagation();
      event.preventDefault();
    };
    addEventListener("click", onClick, { capture: true });
    return () => removeEventListener("click", onClick, { capture: true });
  }, []);

  // When what the timer shows over the screens came up, or null while there is nothing.
  const noticeSince = useRef<number | null>(null);
  useLayoutEffect(() => {
    noticeSince.current = surface.notice ? Date.now() : null;
  }, [surface.notice]);
  const tooSoon = (began: number) => surface.notice !== null && noticeSince.current !== null && began - noticeSince.current < NOTICE_GRACE_MS[surface.notice];
  const dialDownAt = useRef(0);
  const touchDownAt = useRef<number | null>(null);
  // What was in front when the dial went down.
  const pressFront = useRef(on.front);
  const [tooShort, sayTooShort] = useFlash(TOO_SHORT_MS);

  return {
    focus: {
      ...focus,
      // At once, also in the first draw after the screen or the session changed.
      index: inSetup(surface) && focus.preset === null ? (focus.index ?? START_INDEX) : focus.index,
      preset: inSetup(surface) ? (focus.preset ?? undefined) : undefined,
      setting: focus.setting ?? undefined,
      tooShort: tooShort && focus.index !== null && surface.tiles[focus.index]?.hold === true && surface.screen === "deck",
      undo: on.undo ?? undefined,
    } satisfies Focus,
    actions,
    /** The answer that is highlighted while the Stop question is up. */
    answer: focus.answer,
    /** The tile whose hold has run long enough to show, and how far it has got. */
    held: { id: hold.holding, progress: hold.progress },
    turn: (steps: number) => dial({ type: "turn", steps }),
    /** The dial went down. `free` is false while something else has the dial, such as Settings. */
    pressDown: (free: boolean) => {
      pressHeldTile.current = false;
      pressFront.current = on.front;
      dialDownAt.current = Date.now();
      if (free) dial({ type: "pressDown" });
    },
    pressUp: () => {
      if (focusNow.current.holding && Date.now() - dialDownAt.current < HOLD_MS) sayTooShort();
      dial({ type: "pressUp" });
    },
    /**
     * True when nothing may answer this press or hold any more: it went to a tile's hold, or
     * something else came in front while the dial was down.
     */
    isSpent: () => pressHeldTile.current || pressFront.current !== on.front,
    /** True for the second half of a double press whose first half changed what a press means. */
    isDouble: () => dialDownAt.current - movedAt.current < DOUBLE_PRESS_MS,
    /** A press was answered elsewhere and changed what is in front, so the next quick one does nothing. */
    pressMoved: () => {
      movedAt.current = Date.now();
    },
    press: () => {
      if (!tooSoon(dialDownAt.current)) dial({ type: "press" });
    },
    longPress: () => {
      if (!tooSoon(dialDownAt.current)) dial({ type: "hold" });
    },
    back: () => {
      if (!tooSoon(Date.now())) dial({ type: "back" });
    },
    /** Goes round what the timer shows over the screens, so that a tap that came too soon presses nothing. */
    noticeGuard: {
      onPointerDownCapture: () => {
        touchDownAt.current = Date.now();
      },
      onClickCapture: (event: { stopPropagation(): void }) => {
        const began = touchDownAt.current ?? Date.now();
        touchDownAt.current = null;
        if (tooSoon(began)) event.stopPropagation();
      },
    },
  };
}
