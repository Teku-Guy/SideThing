import type { AlwaysOn, Brightness } from "../settings";

/** How long the screen waits untouched before the always-on display takes over. Null is never. */
export function alwaysOnDelayMs(setting: AlwaysOn): number | null {
  if (setting === "1min") return 60_000;
  if (setting === "5min") return 300_000;
  return null;
}

/** True once nothing has been touched for the delay. */
export function isIdle(lastInput: number, now: number, delayMs: number | null): boolean {
  return delayMs !== null && Number.isFinite(now - lastInput) && now - lastInput >= delayMs;
}

/** A wheel turning with pauses shorter than this is one turn. */
export const WHEEL_PAUSE_MS = 200;

/**
 * What is left of the input that woke the screen, and so must do nothing else. One touch arrives
 * as a dozen events, the last of which, the click, is what presses a button.
 */
export interface WakeState {
  /** The fingers that woke it and are still down. */
  pointers: readonly number[];
  /** The keys that woke it and are still down. */
  keys: readonly string[];
  /** A touch woke it, and no new touch or key has begun since: a click now is that touch's. */
  clickDue: boolean;
  /** When the wheel that woke it last moved, or null once it has rested. */
  wheelAt: number | null;
}

export const AWAKE: WakeState = { pointers: [], keys: [], clickDue: false, wheelAt: null };

export type WakeInput =
  /** `primary` is true for the first finger down, false for one that joins it. */
  | { type: "pointerDown"; id: number; primary: boolean }
  | { type: "pointerMove"; id: number }
  /** It came up, or was taken away. */
  | { type: "pointerEnd"; id: number }
  | { type: "click" }
  /** What a browser sends along with a touch: touchstart, mousedown, contextmenu and so on. */
  | { type: "echo" }
  | { type: "keyDown"; key: string; repeat: boolean }
  | { type: "keyUp"; key: string }
  | { type: "wheel"; at: number }
  | { type: "blur" };

/**
 * Whether an input may reach the app (`swallow` is false) and whether it wakes the screen.
 * `asleep` is true while the always-on display is up. The input that wakes is swallowed whole:
 * everything of that touch, key or turn, until the next one begins. No clock decides when a late
 * click is still the waking touch's: it is, until something new has been pressed.
 */
export function stepWake(state: WakeState, asleep: boolean, input: WakeInput): { state: WakeState; swallow: boolean; wakes: boolean } {
  const pass = (next: WakeState = state) => ({ state: next, swallow: false, wakes: false });
  const swallow = (next: WakeState = state) => ({ state: next, swallow: true, wakes: asleep });
  switch (input.type) {
    case "pointerDown": {
      const pointers = state.pointers.filter((id) => id !== input.id);
      // A second finger joining the one that woke the screen is still the same touch.
      if (asleep || (state.pointers.length > 0 && !input.primary)) return swallow({ ...state, pointers: [...pointers, input.id], clickDue: true });
      return pass({ ...state, pointers, clickDue: false });
    }
    case "pointerMove":
      return state.pointers.includes(input.id) ? { ...swallow(), wakes: false } : pass();
    case "pointerEnd":
      // One that went down before the screen slept is let through, so whoever heard it go down
      // also hears it come up. Its click is not.
      if (!state.pointers.includes(input.id)) return pass();
      return { ...swallow({ ...state, pointers: state.pointers.filter((id) => id !== input.id) }), wakes: false };
    case "click":
      if (asleep) return swallow();
      return state.clickDue ? swallow({ ...state, clickDue: state.pointers.length > 0 }) : pass();
    case "echo":
      return asleep || state.clickDue ? { ...swallow(), wakes: false } : pass();
    case "keyDown": {
      const known = state.keys.includes(input.key);
      // A repeat of a key that went down before the screen slept wakes it, but its release must
      // still be heard by whoever heard it go down.
      if (asleep) return swallow(input.repeat || known ? state : { ...state, keys: [...state.keys, input.key] });
      if (known && input.repeat) return swallow();
      // Pressed again without coming up: the release was lost, and this is a new press.
      const keys = state.keys.filter((key) => key !== input.key);
      return pass({ ...state, keys, clickDue: state.pointers.length > 0 && state.clickDue });
    }
    case "keyUp":
      if (!state.keys.includes(input.key)) return pass();
      return { ...swallow({ ...state, keys: state.keys.filter((key) => key !== input.key) }), wakes: false };
    case "wheel":
      if (asleep || (state.wheelAt !== null && input.at - state.wheelAt < WHEEL_PAUSE_MS)) return swallow({ ...state, wheelAt: input.at });
      return pass({ ...state, wheelAt: null });
    case "blur":
      // Whatever was down will not be heard coming up. A click that is still due stays due.
      return pass({ ...AWAKE, clickDue: state.clickDue });
  }
}

/**
 * How dark the layer over the screen is for a brightness setting, 0 (clear) to 0.75. The
 * lowest setting still leaves the screen readable. On the device the backlight should do this
 * instead (guess: not tried), so this layer is the stand-in.
 */
export function dimOpacity(brightness: Brightness): number {
  const share = Math.max(0, Math.min(1, (100 - brightness) / 90));
  return Math.round(share * 75) / 100;
}

/** A clock time as the always-on display writes it: "2:32 PM". */
export function clockTime(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return "";
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

/** A date as the PC-off screen writes it: "Wednesday, December 23". */
export function dateLine(date: Date): string {
  const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][date.getDay()];
  const month = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][date.getMonth()];
  return day && month ? `${day}, ${month} ${date.getDate()}` : "";
}
