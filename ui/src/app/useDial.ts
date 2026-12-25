import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Deck } from "../data/types";
import { isSetting, pressMoved, restMs, startFocus, stepFocus, type Focus, type FocusEvent, type Surface } from "../focus";
import { HOLD_MS } from "../input";
import { useFlash } from "../moments/useFlash";
import { useHold } from "../moments/useHold";
import type { Actions } from "../state/actions";
import type { DataActions } from "../state/useStandIn";

/**
 * For this long after the block-done screen comes up, a press or touch was meant for what was there
 * before it. It is judged by when the press began, so a slow one does not slip through.
 */
export const BLOCK_DONE_GRACE_MS = 800;
/** A press this soon after one that changed what a press means is the second half of a double press, and does nothing. */
export const DOUBLE_PRESS_MS = 400;
/** For this long after a short press on a tile that needs a hold, the screen can say so. */
const TOO_SHORT_MS = 1000;

/**
 * The dial and what it does to the screen in front. What each input means is decided in focus.ts.
 * This keeps the state, carries out the answers, and runs the clocks: the wait before a highlight
 * goes, the hold on a tile, and the pause before the block-done screen listens.
 */
export function useDial(on: {
  surface: Surface;
  deck: Deck;
  /** Names everything that is in front. A press of the dial is spent once this changes. */
  front: string;
  /** The always-on display is up, so no tile can be held. */
  asleep: boolean;
  /** What Back would undo, if anything. */
  undo: "skip" | "reset" | null;
  frozen: boolean;
  /** What the address asks to start with. */
  start: { index: number | null; scrubbing: boolean };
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
    const deckInFront = surface.screen === "deck" && surface.pcOn && !surface.covered && !surface.blockEnded && !on.asleep;
    return deckInFront && place >= 0 ? `page ${deck.page}, tile ${place}` : null;
  };
  const hold = useHold((id) => dataActions.runHeldTile(id), frontFor);
  // What the dial does with an input is worked out just below.
  const dialNow = useRef<(event: FocusEvent) => void>(() => {});
  // When a press last changed what a press means, and when a block was last skipped or reset.
  const movedAt = useRef(-Infinity);
  const lostAt = useRef(-Infinity);
  const actions = useMemo<Actions>(() => {
    // By touch and by the dial: the second tap of a double tap must not skip another block.
    const once = (act: () => void) => () => {
      const now = Date.now();
      if (now - lostAt.current < DOUBLE_PRESS_MS) return;
      lostAt.current = movedAt.current = now;
      act();
    };
    return {
      ...dataActions,
      skipBlock: once(dataActions.skipBlock),
      resetBlock: once(dataActions.resetBlock),
      holdStart: hold.startByPointer,
      holdEnd: hold.end,
      scrubStart: () => dialNow.current({ type: "tapBar" }),
    };
  }, [dataActions, hold.startByPointer, hold.end]);
  // This press of the dial went to holding a tile. Whatever becomes of the hold, it is then
  // neither a press nor a hold of anything else, such as the screen that came up meanwhile.
  const pressHeldTile = useRef(false);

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
      case "togglePlay":
        actions.togglePlay();
        on.onPlayToggled();
        break;
      case "togglePomodoro":
        actions.togglePomodoro();
        break;
      case "dismissBlockDone":
        actions.dismissBlockDone();
        break;
      case "undoTimer":
        dataActions.undoTimer();
        break;
      case "adjustMinutes":
        actions.adjustBlockMinutes(result.deltaMin);
        break;
      case "activate":
        ({ toggle: actions.togglePomodoro, skip: actions.skipBlock, reset: actions.resetBlock })[result.control]();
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
    const rest = frozen ? null : restMs(focus);
    if (rest === null) return;
    const timer = setTimeout(() => dialNow.current({ type: "timeout" }), rest);
    return () => clearTimeout(timer);
  }, [focus, frozen]);

  const front = [surface.screen, deck.page, surface.pcOn, surface.hasTrack, surface.blockEnded, surface.covered, isSetting(surface)].join();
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

  // When the block-done screen came up, or null while it is not showing.
  const doneSince = useRef<number | null>(null);
  useLayoutEffect(() => {
    doneSince.current = surface.blockEnded ? Date.now() : null;
  }, [surface.blockEnded]);
  const tooSoon = (began: number) => doneSince.current !== null && began - doneSince.current < BLOCK_DONE_GRACE_MS;
  const dialDownAt = useRef(0);
  const touchDownAt = useRef<number | null>(null);
  // What was in front when the dial went down.
  const pressFront = useRef(on.front);
  const [tooShort, sayTooShort] = useFlash(TOO_SHORT_MS);

  return {
    focus: {
      ...focus,
      setting: isSetting(surface),
      tooShort: tooShort && focus.index !== null && surface.tiles[focus.index]?.hold === true && surface.screen === "deck",
      undo: on.undo ?? undefined,
    } satisfies Focus & { setting: boolean },
    actions,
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
    /** True while the block-done screen has only just come up. */
    doneTooSoon: () => tooSoon(Date.now()),
    press: () => {
      if (!tooSoon(dialDownAt.current)) dial({ type: "press" });
    },
    longPress: () => {
      if (!tooSoon(dialDownAt.current)) dial({ type: "hold" });
    },
    back: () => {
      if (!tooSoon(Date.now())) dial({ type: "back" });
    },
    /** Goes round the block-done screen, so that a tap that came too soon presses nothing. */
    blockDoneGuard: {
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
