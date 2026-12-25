import { clampLength, DEFAULT_MINUTES } from "./data/pomodoro";
import type { TimerKind } from "./data/types";
import { DEFAULT_LOOK, isLook, type LookId } from "./looks/ids";
import { FAMILIES } from "./mascots/families";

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


export const ALWAYS_ON = ["off", "1min", "5min"] as const;
export type AlwaysOn = (typeof ALWAYS_ON)[number];
/** Screen brightness in steps of ten percent, 10 to 100. */
export const BRIGHTNESS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
export type Brightness = (typeof BRIGHTNESS)[number];

/** Which character keeps you company: the look's own, or one of the thirteen by its first version's id. */
export const BUDDIES = ["auto", ...FAMILIES.map((family) => family[0])] as const;
export type Buddy = (typeof BUDDIES)[number];
export const BUDDY_VERSIONS = [0, 1, 2] as const;
export type BuddyVersion = (typeof BUDDY_VERSIONS)[number];
/**
 * Whether the buddies are switched on. Off, the default, shows no buddy anywhere but on the
 * Settings page where one is chosen. On puts the buddy on the screens and the always-on display.
 */
export const BUDDY_SHOWS = ["off", "on"] as const;
export type BuddyShows = (typeof BUDDY_SHOWS)[number];

export interface Settings {
  look: LookId;
  mode: Mode;
  effects: Effects;
  screen: ScreenId;
  buddy: Buddy;
  /** Which of the character's three versions. */
  buddyVersion: BuddyVersion;
  buddyShows: BuddyShows;
  /** How long the screen is left alone before the always-on display takes over. */
  alwaysOn: AlwaysOn;
  /** How bright the screen is. Below 100 a dark layer dims it, see `moments/idle.ts`. */
  brightness: Brightness;
}

export const DEFAULTS: Settings = {
  look: DEFAULT_LOOK,
  mode: "dark",
  effects: "rich",
  screen: "now",
  buddy: "auto",
  buddyVersion: 0,
  buddyShows: "off",
  alwaysOn: "5min",
  brightness: 100,
};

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
    buddy: BUDDIES.find((item) => item === stored.buddy) ?? DEFAULTS.buddy,
    buddyVersion: BUDDY_VERSIONS.find((item) => item === stored.buddyVersion) ?? DEFAULTS.buddyVersion,
    // `?buddyShows=on` in the address wins, so a screenshot can ask for the buddy.
    buddyShows: pick(from("buddyShows", "buddyShows"), BUDDY_SHOWS) ?? DEFAULTS.buddyShows,
    alwaysOn: pick(stored.alwaysOn, ALWAYS_ON) ?? DEFAULTS.alwaysOn,
    brightness: BRIGHTNESS.find((step) => step === stored.brightness) ?? DEFAULTS.brightness,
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
    const { look, mode, effects, alwaysOn, brightness, buddy, buddyVersion, buddyShows } = settings;
    localStorage.setItem(STORE_KEY, JSON.stringify({ look, mode, effects, alwaysOn, brightness, buddy, buddyVersion, buddyShows }));
  } catch {
    // Storage can be off or full. The choice then lasts until the page closes.
  }
}

const LENGTHS_KEY = "sidething.pomodoro";

/** The timer's two lengths, in minutes: how the person likes to work. */
export interface TimerLengths {
  workMin: number;
  breakMin: number;
  /** A countdown or a stopwatch, when that is what the timer was set to. Left out for the Pomodoro. */
  kind?: TimerKind;
}

/** The lengths as they were saved. One that is missing or cannot be set is what a new device starts with. */
export function readLengths(saved: string | null): TimerLengths {
  let stored: { workMin?: unknown; breakMin?: unknown; kind?: unknown } = {};
  try {
    stored = Object(saved ? JSON.parse(saved) : {}) as typeof stored;
  } catch {
    stored = {};
  }
  const { workMin, breakMin, kind } = stored;
  return {
    ...((kind === "countdown" || kind === "stopwatch") && { kind }),
    workMin: typeof workMin === "number" ? clampLength("work", workMin) : DEFAULT_MINUTES.work,
    breakMin: typeof breakMin === "number" ? clampLength("break", breakMin) : DEFAULT_MINUTES.break,
  };
}

export function loadLengths(): TimerLengths {
  try {
    return readLengths(localStorage.getItem(LENGTHS_KEY));
  } catch {
    return readLengths(null);
  }
}

/** The two lengths. The session that runs and the work by day are kept apart from them, see `state/kept.ts`. */
export function saveLengths({ workMin, breakMin, kind }: TimerLengths): void {
  try {
    localStorage.setItem(LENGTHS_KEY, JSON.stringify({ workMin, breakMin, ...(kind && { kind }) }));
  } catch {
    // Storage can be off or full. The lengths then last until the page closes.
  }
}
