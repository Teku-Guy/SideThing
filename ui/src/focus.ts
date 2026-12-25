import { DECK_TILES } from "./data/deck";
import { STEP_MIN } from "./data/pomodoro";
import type { ScreenId } from "./settings";

export { DECK_TILES };

/**
 * What the dial does on the screen in front, with nothing about how it looks. The dial belongs
 * to the screen: it moves a highlight over the Deck's tiles and the timer's controls, scrubs the
 * track once its bar was tapped, sets the length of a block that has not begun, and is the volume
 * everywhere else. The app feeds this module what
 * the dial did and what is in front, and carries out the answer. Every decision is here.
 *
 * There are no timers in here. `restMs` says how long a state may be left alone, and the app sends
 * `timeout` once that time has passed. Every dial input that a highlight or scrubbing answers to
 * gives back a new state object, which is what starts the wait again.
 */
export interface FocusState {
  /** The highlighted tile or control, in reading order, or null while nothing is highlighted. */
  index: number | null;
  /** The track bar was tapped: the dial moves through the track. */
  scrubbing: boolean;
  /** The dial is down on a tile that needs a full hold, and that hold is running. */
  holding: boolean;
  /** Where the highlight was when it went because the dial was left alone. The next press only brings it back there. */
  rested: number | null;
}

/** What a screen draws of the dial. */
export interface Focus extends Pick<FocusState, "index" | "scrubbing"> {
  /** The highlighted tile needs a full hold and was only pressed: true for a second, to say "hold". */
  tooShort?: boolean;
  /** What Back would undo right now on the Pomodoro screen, for five seconds after a skip or a reset. */
  undo?: "skip" | "reset";
}

/** What is in front of the person when the dial moves. */
export interface Surface {
  screen: ScreenId;
  /** The deck's tiles, in reading order. */
  tiles: readonly { hold?: boolean }[];
  pcOn: boolean;
  /** Something is playing or paused, so there is a track to play, pause and scrub. */
  hasTrack: boolean;
  /** The current block has not begun (`isReady`), so on the Pomodoro screen the dial sets its length. */
  timerReady: boolean;
  /** The block-done screen is up. */
  blockEnded: boolean;
  /** The block that ended was the last one, so a press closes that screen and starts nothing. */
  sessionOver: boolean;
  /** The timer was skipped or reset a moment ago, and Back can still put it back. */
  undoable: boolean;
  /** Something else is over the screen (Settings, the buddy home, a peek), so nothing on it can be selected. */
  covered: boolean;
}

export type FocusEvent =
  | { type: "turn"; steps: number }
  /** The dial went down, and came up. A press or a hold is reported as well, by its own event. */
  | { type: "pressDown" }
  | { type: "pressUp" }
  /** A short press, after its `pressUp`. */
  | { type: "press" }
  /** The dial has been down long enough to count as a hold. */
  | { type: "hold" }
  | { type: "back" }
  /** A touch on the track bar or its times. */
  | { type: "tapBar" }
  /** A touch on any control. The finger has taken over from the dial. */
  | { type: "touch" }
  /** The state was left alone for `restMs`. */
  | { type: "timeout" }
  /** Another screen is in front, or something came over this one. */
  | { type: "screenChange" }
  /** The screen in front has more or fewer tiles than before. */
  | { type: "countChanged" };

export type PomodoroControl = "toggle" | "skip" | "reset";

/** What the app should do now. */
export type FocusResult =
  | { do: "nothing" }
  /** Change the volume by this much of its whole range, and show it. */
  | { do: "volumeBy"; share: number }
  | { do: "seekBy"; seconds: number }
  | { do: "togglePlay" }
  | { do: "togglePomodoro" }
  /** Close the block-done screen. The next block stays ready. */
  | { do: "dismissBlockDone" }
  /** Put the timer back to what it was before the skip or reset. */
  | { do: "undoTimer" }
  /** Make the current block this many minutes longer or shorter. */
  | { do: "adjustMinutes"; deltaMin: number }
  | { do: "runTile"; index: number }
  | { do: "activate"; control: PomodoroControl }
  | { do: "holdStart"; index: number }
  | { do: "holdEnd" }
  | { do: "openSettings" };

/** One step of the dial is this much of the volume range. */
export const VOLUME_STEP = 0.05;
/** One step of the dial is this many seconds of the track while scrubbing. */
export const SCRUB_STEP_SEC = 5;
/** Scrubbing ends when the dial is left alone this long. */
export const SCRUB_REST_MS = 4000;
/** The highlight goes when the dial is left alone this long. */
export const HIGHLIGHT_REST_MS = 15_000;
/** The Pomodoro screen's controls in the order every look draws them. */
export const POMODORO_CONTROLS: readonly PomodoroControl[] = ["toggle", "skip", "reset"];

export const NO_FOCUS: FocusState = { index: null, scrubbing: false, holding: false, rested: null };

/** True while a turn of the dial sets the length of the current block. Nothing is highlighted then. */
export const isSetting = (surface: Surface) =>
  surface.screen === "pomodoro" && surface.timerReady && !surface.covered && !surface.blockEnded;

/** What a turn can move through on the screen in front: one entry each, saying whether it needs a hold. */
function itemsOf(surface: Surface): readonly { hold?: boolean }[] {
  if (surface.covered || surface.blockEnded || isSetting(surface)) return [];
  if (surface.screen === "pomodoro") return POMODORO_CONTROLS.map(() => ({}));
  // No look draws more tiles than this, so the highlight never goes to one that is not shown.
  if (surface.screen === "deck" && surface.pcOn) return surface.tiles.slice(0, DECK_TILES);
  return [];
}

const canScrub = (surface: Surface) =>
  surface.screen === "now" && surface.pcOn && surface.hasTrack && !surface.covered && !surface.blockEnded;

/** The state to begin with. A highlight or scrubbing that was asked for is kept only where it fits. */
export function startFocus(surface: Surface, wanted: { index?: number | null; scrubbing?: boolean } = {}): FocusState {
  const index = wanted.index ?? null;
  const fits = index !== null && Number.isInteger(index) && index >= 0 && index < itemsOf(surface).length;
  return { ...NO_FOCUS, index: fits ? index : null, scrubbing: wanted.scrubbing === true && canScrub(surface) };
}

/** How long this state may be left alone before the app sends `timeout`, or null for as long as it likes. */
export function restMs(state: FocusState): number | null {
  if (state.holding) return null;
  if (state.scrubbing) return SCRUB_REST_MS;
  return state.index === null ? null : HIGHLIGHT_REST_MS;
}

export function stepFocus(surface: Surface, state: FocusState, event: FocusEvent): { state: FocusState; result: FocusResult } {
  const answer = (next: FocusState, result: FocusResult = { do: "nothing" }) => ({ state: next, result });
  const items = itemsOf(surface);
  const item = state.index === null ? undefined : items[state.index];
  const clear = state.index === null && !state.scrubbing && !state.holding && state.rested === null;

  switch (event.type) {
    case "turn": {
      const steps = Number.isFinite(event.steps) ? Math.trunc(event.steps) : 0;
      // A turn while a tile is being held must not carry the hold to another tile.
      if (steps === 0 || state.holding) return answer(state);
      if (state.scrubbing) return answer({ ...state }, { do: "seekBy", seconds: steps * SCRUB_STEP_SEC });
      if (isSetting(surface)) return answer(clear ? state : NO_FOCUS, { do: "adjustMinutes", deltaMin: steps * STEP_MIN });
      if (items.length > 0) {
        // The first step lands on the first item, or going left on the last.
        const from = state.index ?? (steps > 0 ? -1 : 0);
        return answer({ ...state, rested: null, index: (((from + steps) % items.length) + items.length) % items.length });
      }
      return answer(state, surface.pcOn ? { do: "volumeBy", share: steps * VOLUME_STEP } : { do: "nothing" });
    }
    case "pressDown":
      if (item?.hold && state.index !== null) return answer({ ...state, holding: true }, { do: "holdStart", index: state.index });
      return answer(clear ? state : { ...state });
    case "pressUp":
      return state.holding ? answer({ ...state, holding: false }, { do: "holdEnd" }) : answer(state);
    case "press":
      if (state.scrubbing) return answer(NO_FOCUS);
      if (item && state.index !== null) {
        // A tile that needs a hold never runs on a short press.
        if (item.hold) return answer({ ...state });
        const control = POMODORO_CONTROLS[state.index];
        if (surface.screen === "pomodoro" && control) return answer({ ...state }, { do: "activate", control });
        return answer({ ...state }, { do: "runTile", index: state.index });
      }
      if (surface.blockEnded) return answer(clear ? state : NO_FOCUS, { do: surface.sessionOver ? "dismissBlockDone" : "togglePomodoro" });
      // The highlight went by itself. Whoever presses may still count on it, so this only shows it.
      if (state.rested !== null && items[state.rested]) return answer({ ...NO_FOCUS, index: state.rested });
      // The timer runs without the PC, so with the PC off a press is always the timer's.
      if (surface.screen === "pomodoro" || !surface.pcOn) return answer(state, { do: "togglePomodoro" });
      // On the Deck a press is about the tiles, never the music: with none highlighted it shows where it is.
      if (surface.screen === "deck") return answer(items.length > 0 ? { ...NO_FOCUS, index: 0 } : state);
      return answer(state, surface.hasTrack ? { do: "togglePlay" } : { do: "nothing" });
    case "hold":
      // On a tile that needs a hold, the hold is the tile's.
      return answer(state, state.holding || item?.hold ? { do: "nothing" } : { do: "openSettings" });
    case "back":
      // The highlight stays, so letting the dial go afterwards does not count as a press elsewhere.
      if (state.holding) return answer({ ...state, holding: false }, { do: "holdEnd" });
      // Also over the block-done screen, which a skip of the last block brings up.
      if (surface.undoable && surface.screen === "pomodoro" && !surface.covered) return answer(clear ? state : NO_FOCUS, { do: "undoTimer" });
      // Back is "later": only the screen's own second button ends the session.
      if (surface.blockEnded) return answer(clear ? state : NO_FOCUS, { do: "dismissBlockDone" });
      return answer(clear ? state : NO_FOCUS);
    case "touch":
      // What ends a hold by the dial is decided in moments/hold.ts, not here.
      return answer(clear || state.holding ? state : NO_FOCUS);
    case "tapBar":
      return answer(canScrub(surface) ? { ...NO_FOCUS, scrubbing: true } : state);
    case "timeout":
      return answer(clear || state.holding ? state : { ...NO_FOCUS, rested: state.index ?? state.rested });
    case "screenChange":
      return answer(clear ? state : NO_FOCUS, state.holding ? { do: "holdEnd" } : { do: "nothing" });
    case "countChanged":
      // The tile being held may not be the one it was: a hold must not run something else.
      if (state.holding) return answer(NO_FOCUS, { do: "holdEnd" });
      if (state.rested !== null && !items[state.rested]) return answer(NO_FOCUS);
      return answer(state.index !== null && !item ? { ...state, index: null } : state);
  }
}

/**
 * True when a press made the next press mean something else: it skipped or reset, closed the
 * block-done screen, ended scrubbing, or showed the highlight. A quick second press was then meant
 * for what the first one did, so the app ignores it. Pausing or running a tile twice is not that.
 */
export function pressMoved(surface: Pick<Surface, "blockEnded">, before: FocusState, after: FocusState, result: FocusResult): boolean {
  if (surface.blockEnded || (result.do === "activate" && result.control !== "toggle")) return true;
  return before.index !== after.index || before.scrubbing !== after.scrubbing;
}
