import { DECK_TILES } from "./data/deck";
import { PRESETS, stepOf, type PresetId, type TimerNotice } from "./data/pomodoro";
import type { Phase } from "./data/types";
import type { ScreenId } from "./settings";

export { DECK_TILES };

/**
 * What the dial does on the screen in front, with nothing about how it looks. The dial belongs
 * to the screen: it moves a highlight over the Deck's tiles and the timer's controls, scrubs the
 * track once its bar was tapped, picks a preset or sets the two lengths of the timer before a session, and is the
 * volume everywhere else. What the timer shows over the screens (the Stop question, the summary, the
 * notice of a changeover) takes the dial first. The app feeds this module what the dial did and what
 * is in front, and carries out the answer. Every decision is here.
 *
 * There are no timers in here. `restMs` says how long a state may be left alone, and the app sends
 * `timeout` once that time has passed. Every dial input that a highlight or scrubbing answers to
 * gives back a new state object, which is what starts the wait again.
 */
export interface FocusState {
  /** The highlighted tile or control, in reading order, or null while nothing is highlighted. */
  index: number | null;
  /** The highlighted preset on the timer's setup screen, counted from 0, or null. `index` is null while there is one. */
  preset: number | null;
  /** The track bar was tapped: the dial moves through the track. */
  scrubbing: boolean;
  /** The dial is down on a tile that needs a full hold, and that hold is running. */
  holding: boolean;
  /** The length that is open on the timer's setup screen: a turn changes it. */
  setting: Phase | null;
  /** The answer that is highlighted while the Stop question is up. */
  answer: StopAnswer;
  /** Where the highlight was when it went because the dial was left alone. The next press only brings it back there. */
  rested: number | null;
}

export type StopAnswer = "stop" | "keep";

/** What a screen draws of the dial. */
export interface Focus extends Pick<FocusState, "index" | "scrubbing"> {
  /** The length that is open on the timer's setup screen: "work" or "break". */
  setting?: Phase;
  /** The highlighted preset on the timer's setup screen, counted from 0. Left out when none is; `index` is null when one is. */
  preset?: number;
  /** The highlighted tile needs a full hold and was only pressed: true for a second, to say "hold". */
  tooShort?: boolean;
  /** What Back would undo right now on the Pomodoro screen, for five seconds after a skip. */
  undo?: "skip";
}

/** What is in front of the person when the dial moves. */
export interface Surface {
  screen: ScreenId;
  /** The deck's tiles, in reading order. */
  tiles: readonly { hold?: boolean }[];
  pcOn: boolean;
  /** Something is playing or paused, so there is a track to play, pause and scrub. */
  hasTrack: boolean;
  /** There is no session, so the Pomodoro screen has its presets, its two lengths and Start. */
  timerSetup: boolean;
  /** What the timer shows over the screens, if anything. */
  notice: TimerNotice | null;
  /** The timer was skipped a moment ago, and Back can still put it back. */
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
  /** A touch on one of the timer's two lengths: opens it, or closes it when it is open. */
  | { type: "tapLength"; which: Phase }
  /** A touch on one of the timer's presets. */
  | { type: "tapPreset"; id: PresetId }
  /** A touch on any control. The finger has taken over from the dial. */
  | { type: "touch" }
  /** The state was left alone for `restMs`. */
  | { type: "timeout" }
  /** Another screen is in front, or something came over this one. */
  | { type: "screenChange" }
  /** The screen in front has more or fewer tiles than before. */
  | { type: "countChanged" };

export type PomodoroControl = "toggle" | "skip" | "stop";

/** What the app should do now. */
export type FocusResult =
  | { do: "nothing" }
  /** Change the volume by this much of its whole range, and show it. */
  | { do: "volumeBy"; share: number }
  | { do: "seekBy"; seconds: number }
  | { do: "togglePlay" }
  | { do: "togglePomodoro" }
  | { do: "startSession" }
  /** Put away what the timer shows over the screens. */
  | { do: "dismissTurn" }
  | { do: "dismissSummary" }
  /** The answer to the Stop question. */
  | { do: "confirmStop" }
  | { do: "cancelStop" }
  /** Put the timer back to what it was before the skip. */
  | { do: "undoTimer" }
  /** Make one of the two lengths this many minutes longer or shorter. */
  | { do: "adjustLength"; which: Phase; deltaMin: number }
  /** Set both lengths to those of this preset. */
  | { do: "usePreset"; id: PresetId }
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
/** The Stop question goes when it is left alone this long, and the session goes on. */
export const QUESTION_REST_MS = 15_000;
/** The Pomodoro screen's controls during a session, in the order every look draws them. */
export const POMODORO_CONTROLS: readonly PomodoroControl[] = ["toggle", "skip", "stop"];
/** What `index` counts before a session, in the order every look draws it. The presets come before these, and `preset` counts them. */
export const SETUP_STOPS = ["work", "break", "start"] as const;
/** Where the highlight rests before a session, so that one press starts. */
export const START_INDEX = SETUP_STOPS.indexOf("start");

export const NO_FOCUS: FocusState = { index: null, preset: null, scrubbing: false, holding: false, setting: null, answer: "stop", rested: null };

/** True while the timer's setup screen has the dial. */
export const inSetup = (surface: Surface) => surface.screen === "pomodoro" && surface.timerSetup && !surface.covered && surface.notice === null;

/** The state with nothing chosen. Before a session that is a highlight on Start. */
const atRest = (surface: Surface): FocusState => (inSetup(surface) ? { ...NO_FOCUS, index: START_INDEX } : NO_FOCUS);

/** What a turn can move through on the screen in front: one entry each, saying whether it needs a hold. */
function itemsOf(surface: Surface): readonly { hold?: boolean }[] {
  if (surface.covered || surface.notice) return [];
  if (surface.screen === "pomodoro") return (surface.timerSetup ? SETUP_STOPS : POMODORO_CONTROLS).map(() => ({}));
  // No look draws more tiles than this, so the highlight never goes to one that is not shown.
  if (surface.screen === "deck" && surface.pcOn) return surface.tiles.slice(0, DECK_TILES);
  return [];
}

const canScrub = (surface: Surface) =>
  surface.screen === "now" && surface.pcOn && surface.hasTrack && !surface.covered && !surface.notice;

/** The state to begin with. A highlight, an open length or scrubbing that was asked for is kept only where it fits. */
export function startFocus(surface: Surface, wanted: { index?: number | null; scrubbing?: boolean; setting?: Phase | null; preset?: number | null } = {}): FocusState {
  if (inSetup(surface) && wanted.setting) return openAt(wanted.setting);
  if (inSetup(surface) && PRESETS[wanted.preset ?? -1]) return { ...NO_FOCUS, preset: wanted.preset ?? null };
  const index = wanted.index ?? null;
  const fits = index !== null && Number.isInteger(index) && index >= 0 && index < itemsOf(surface).length;
  return { ...atRest(surface), ...(fits && { index }), scrubbing: wanted.scrubbing === true && canScrub(surface) };
}

/** A length that is open, with the highlight on it. */
const openAt = (which: Phase): FocusState => ({ ...NO_FOCUS, index: SETUP_STOPS.indexOf(which), setting: which });

/**
 * Where the highlight is before a session once the dial has turned: over the presets, Work, the break
 * and Start, which is one row with two ends. It does not go round, so a quick turn back always ends on
 * the first preset, and a turn on from Start stays there.
 */
function turnSetup(state: FocusState, steps: number): FocusState {
  const from = state.preset ?? PRESETS.length + (state.index ?? START_INDEX);
  const to = Math.max(0, Math.min(PRESETS.length + START_INDEX, from + steps));
  return { ...NO_FOCUS, ...(to < PRESETS.length ? { preset: to } : { index: to - PRESETS.length }) };
}

/** How long this state may be left alone before the app sends `timeout`, or null for as long as it likes. `notice` is what the timer shows over the screens. */
export function restMs(state: FocusState, notice: TimerNotice | null = null): number | null {
  if (notice) return notice === "stop" ? QUESTION_REST_MS : null;
  if (state.holding) return null;
  if (state.scrubbing) return SCRUB_REST_MS;
  return state.index === null && state.preset === null ? null : HIGHLIGHT_REST_MS;
}

export function stepFocus(surface: Surface, state: FocusState, event: FocusEvent): { state: FocusState; result: FocusResult } {
  const answer = (next: FocusState, result: FocusResult = { do: "nothing" }) => ({ state: next, result });
  if (surface.notice && !state.holding) return stepNotice(surface, surface.notice, state, event);
  const none = atRest(surface);
  const items = itemsOf(surface);
  const item = state.index === null ? undefined : items[state.index];
  const clear = state.index === none.index && state.preset === null && !state.scrubbing && !state.holding && state.setting === null && state.rested === null;
  /** Nothing chosen any more. The same state when nothing was, so that no wait starts again. */
  const cleared = clear ? state : none;

  switch (event.type) {
    case "turn": {
      const steps = Number.isFinite(event.steps) ? Math.trunc(event.steps) : 0;
      // A turn while a tile is being held must not carry the hold to another tile.
      if (steps === 0 || state.holding) return answer(state);
      if (state.scrubbing) return answer({ ...state }, { do: "seekBy", seconds: steps * SCRUB_STEP_SEC });
      if (state.setting) return answer({ ...state }, { do: "adjustLength", which: state.setting, deltaMin: steps * stepOf(state.setting) });
      if (inSetup(surface)) return answer(turnSetup(state, steps));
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
      // Before a session: a preset is used and the highlight goes on to Start, a length opens, an open one is kept and the highlight goes on to the next stop, and Start starts.
      if (inSetup(surface)) {
        const preset = PRESETS[state.preset ?? -1];
        if (preset) return answer(none, { do: "usePreset", id: preset.id });
        const at = state.index ?? START_INDEX;
        if (state.setting) return answer({ ...NO_FOCUS, index: at + 1 });
        const stop = SETUP_STOPS[at];
        return stop === "work" || stop === "break" ? answer(openAt(stop)) : answer(NO_FOCUS, { do: "startSession" });
      }
      if (item && state.index !== null) {
        // A tile that needs a hold never runs on a short press.
        if (item.hold) return answer({ ...state });
        const control = POMODORO_CONTROLS[state.index];
        if (surface.screen === "pomodoro" && control) return answer({ ...state }, { do: "activate", control });
        return answer({ ...state }, { do: "runTile", index: state.index });
      }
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
      if (surface.undoable && surface.screen === "pomodoro" && !surface.covered) return answer(cleared, { do: "undoTimer" });
      // An open length keeps its value and closes, with the highlight still on it.
      if (state.setting) return answer({ ...state, setting: null });
      return answer(cleared);
    case "touch":
      // What ends a hold by the dial is decided in moments/hold.ts, not here.
      // An open length stays open: the finger may be on its minus or its plus, and the wait starts again.
      if (state.setting) return answer({ ...state });
      return answer(state.holding ? state : cleared);
    case "tapLength":
      if (!inSetup(surface)) return answer(state);
      return answer(state.setting === event.which ? { ...state, setting: null } : openAt(event.which));
    case "tapPreset":
      // An open length closes: its value has just been replaced.
      return inSetup(surface) ? answer(none, { do: "usePreset", id: event.id }) : answer(state);
    case "tapBar":
      return answer(canScrub(surface) ? { ...NO_FOCUS, scrubbing: true } : state);
    case "timeout":
      // Before a session the highlight goes home to Start, where everybody can see it, so nothing is kept in mind.
      if (inSetup(surface)) return answer(cleared);
      return answer(clear || state.holding ? state : { ...NO_FOCUS, rested: state.index ?? state.rested });
    case "screenChange":
      return answer(cleared, state.holding ? { do: "holdEnd" } : { do: "nothing" });
    case "countChanged":
      // The tile being held may not be the one it was: a hold must not run something else.
      if (state.holding) return answer(NO_FOCUS, { do: "holdEnd" });
      if (state.rested !== null && !items[state.rested]) return answer(NO_FOCUS);
      return answer(state.index !== null && !item ? { ...state, index: null } : state);
  }
}

/** The dial while the timer shows something over the screens. A press or Back is about that, and never about what is behind it. */
function stepNotice(surface: Surface, notice: TimerNotice, state: FocusState, event: FocusEvent): { state: FocusState; result: FocusResult } {
  const answer = (next: FocusState, result: FocusResult = { do: "nothing" }) => ({ state: next, result });
  switch (event.type) {
    case "screenChange":
      return answer(NO_FOCUS);
    case "turn": {
      const steps = Number.isFinite(event.steps) ? Math.trunc(event.steps) : 0;
      if (steps === 0) return answer(state);
      if (notice === "stop") return answer({ ...state, answer: steps % 2 === 0 ? state.answer : state.answer === "stop" ? "keep" : "stop" });
      // The volume shows above a changeover. The summary has nothing to turn.
      return answer(state, notice === "turn" && surface.pcOn ? { do: "volumeBy", share: steps * VOLUME_STEP } : { do: "nothing" });
    }
    // A slow press is still a press: nothing here needs a hold, and Settings would hide the question.
    case "press":
    case "hold":
      if (notice === "stop") return answer(NO_FOCUS, { do: state.answer === "stop" ? "confirmStop" : "cancelStop" });
      return answer(NO_FOCUS, { do: notice === "turn" ? "dismissTurn" : "dismissSummary" });
    case "back":
      return answer(NO_FOCUS, { do: notice === "stop" ? "cancelStop" : notice === "turn" ? "dismissTurn" : "dismissSummary" });
    case "timeout":
      return answer(state, { do: notice === "stop" ? "cancelStop" : "nothing" });
    default:
      return answer(state);
  }
}

/**
 * True when a press made the next press mean something else: it skipped or asked to stop, started a
 * session, used a preset, answered what the timer showed, opened or closed a length, ended scrubbing, or showed the
 * highlight. A quick second press was then meant for what the first one did, so the app ignores it.
 * Pausing or running a tile twice is not that.
 */
export function pressMoved(surface: Pick<Surface, "notice">, before: FocusState, after: FocusState, result: FocusResult): boolean {
  if (surface.notice || result.do === "startSession" || (result.do === "activate" && result.control !== "toggle")) return true;
  return before.index !== after.index || before.scrubbing !== after.scrubbing || before.setting !== after.setting;
}
