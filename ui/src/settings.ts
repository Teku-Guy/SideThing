import { DEFAULT_LOOK, isLook, type LookId } from "./looks/ids";

export type Mode = "dark" | "light";
export type Effects = "rich" | "lite";
export const SCREENS = ["now", "pomodoro", "stats", "deck"] as const;
export type ScreenId = (typeof SCREENS)[number];

export const SCREEN_NAMES: Record<ScreenId, string> = {
  now: "Now playing",
  pomodoro: "Pomodoro",
  stats: "Stats",
  deck: "Deck",
};


export interface Settings {
  look: LookId;
  mode: Mode;
  effects: Effects;
  screen: ScreenId;
}

export const DEFAULTS: Settings = { look: DEFAULT_LOOK, mode: "dark", effects: "rich", screen: "now" };

const STORE_KEY = "sidething.settings";

function pick<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return allowed.find((item) => item === value);
}

/**
 * Settings come from the page address first (?look=&mode=&fx=&screen=), then from what
 * the browser saved, then from the defaults. An unknown value is ignored, never an error.
 */
export function readSettings(search: string, saved: string | null): Settings {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = saved ? JSON.parse(saved) : {};
    if (parsed && typeof parsed === "object") stored = parsed as Record<string, unknown>;
  } catch {
    stored = {};
  }
  const url = new URLSearchParams(search);
  const from = (key: string, storeKey: string): unknown => url.get(key) ?? stored[storeKey];
  const look = from("look", "look");
  return {
    look: typeof look === "string" && isLook(look) ? look : DEFAULTS.look,
    mode: pick(from("mode", "mode"), ["dark", "light"] as const) ?? DEFAULTS.mode,
    effects: pick(from("fx", "effects"), ["rich", "lite"] as const) ?? DEFAULTS.effects,
    screen: pick(url.get("screen"), SCREENS) ?? DEFAULTS.screen,
  };
}

export function loadSettings(): Settings {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORE_KEY);
  } catch {
    saved = null;
  }
  return readSettings(location.search, saved);
}

/** The screen is not saved: the UI always opens on the address's screen or the first one. */
export function saveSettings(settings: Settings): void {
  try {
    const { look, mode, effects } = settings;
    localStorage.setItem(STORE_KEY, JSON.stringify({ look, mode, effects }));
  } catch {
    // Storage can be off or full. The choice then lasts until the page closes.
  }
}
