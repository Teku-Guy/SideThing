import { LOOKS } from "../looks/ids";
import { buddyFor } from "../mascots/buddy";
import { MASCOTS } from "../mascots/registry";
import { ALWAYS_ON, BRIGHTNESS, BUDDIES, BUDDY_SHOWS, BUDDY_VERSIONS, DEFAULTS, type Mode, type Settings } from "../settings";
import type { Row } from "./model";

const MODES = ["dark", "light"] as const;
const BUDDY_SHOWS_NAMES: Record<(typeof BUDDY_SHOWS)[number], string> = { off: "Off", on: "On" };

/** The mascot a set of row values stands for: what the Settings page draws as its preview. */
export function mascotOf(values: Readonly<Record<string, number>>) {
  return buddyFor({
    look: LOOKS[values.look ?? -1]?.id ?? LOOKS[0]!.id,
    buddy: BUDDIES[values.buddy ?? -1] ?? "auto",
    buddyVersion: values.buddyVersion ?? 0,
  });
}

/** Whether a set of row values has the buddies switched on. */
export function buddiesOn(values: Readonly<Record<string, number>>): boolean {
  return BUDDY_SHOWS[values.buddyShows ?? -1] === "on";
}

/** The colour mode a set of row values stands for. */
export function modeOf(values: Readonly<Record<string, number>>): Mode {
  return MODES[values.mode ?? -1] ?? "dark";
}

const ALWAYS_ON_NAMES: Record<(typeof ALWAYS_ON)[number], string> = { off: "Off", "1min": "After 1 min", "5min": "After 5 min" };

/**
 * The rows of the Settings page. Look opens its own page, because seeing every look together
 * helps; the short rows change in place. Reset settings puts every row above it back to the
 * defaults in `settings.ts`. The screen and the effects level have no row, so they stay.
 */
export const ROWS: readonly Row[] = [
  { id: "look", label: "Look", options: LOOKS.map((look) => look.name), opens: "page" },
  { id: "mode", label: "Mode", options: ["Dark", "Light"], opens: "inline" },
  { id: "buddyShows", label: "Buddies", options: BUDDY_SHOWS.map((value) => BUDDY_SHOWS_NAMES[value]), opens: "inline" },
  {
    id: "buddy",
    label: "Buddy",
    options: BUDDIES.map((buddy) => (buddy === "auto" ? "Match the look" : MASCOTS[buddy].name)),
    opens: "page",
  },
  {
    id: "buddyVersion",
    label: "Buddy version",
    options: ["First", "Second", "Third"],
    opens: "inline",
    // The versions are named after what they are: "Columns", "Stones", "Volcano".
    says: (option, values) => MASCOTS[mascotOf({ ...values, buddyVersion: option })].vname,
  },
  { id: "alwaysOn", label: "Always-on", options: ALWAYS_ON.map((value) => ALWAYS_ON_NAMES[value]), opens: "inline" },
  { id: "brightness", label: "Brightness", options: BRIGHTNESS.map((step) => `${step}%`), opens: "inline", clamps: true },
  {
    id: "reset",
    label: "Reset settings",
    options: [],
    opens: "confirm",
    restores: valuesOf(DEFAULTS),
    says: (_, values) => (atDefaults(values) ? "All default" : ""),
  },
];

/** Whether every row stands at its default. */
export function atDefaults(values: Readonly<Record<string, number>>): boolean {
  return Object.entries(valuesOf(DEFAULTS)).every(([id, index]) => values[id] === index);
}

/** Which option of each row the settings stand at. */
export function valuesOf(settings: Settings): Record<string, number> {
  return {
    look: LOOKS.findIndex((look) => look.id === settings.look),
    mode: MODES.indexOf(settings.mode),
    buddy: BUDDIES.indexOf(settings.buddy),
    buddyVersion: BUDDY_VERSIONS.indexOf(settings.buddyVersion),
    buddyShows: BUDDY_SHOWS.indexOf(settings.buddyShows),
    alwaysOn: ALWAYS_ON.indexOf(settings.alwaysOn),
    brightness: BRIGHTNESS.indexOf(settings.brightness),
  };
}

/** The settings with each row's chosen option applied. An index that names nothing changes nothing. */
export function applyValues(settings: Settings, values: Readonly<Record<string, number>>): Settings {
  return {
    ...settings,
    look: LOOKS[values.look ?? -1]?.id ?? settings.look,
    mode: MODES[values.mode ?? -1] ?? settings.mode,
    buddy: BUDDIES[values.buddy ?? -1] ?? settings.buddy,
    buddyVersion: BUDDY_VERSIONS[values.buddyVersion ?? -1] ?? settings.buddyVersion,
    buddyShows: BUDDY_SHOWS[values.buddyShows ?? -1] ?? settings.buddyShows,
    alwaysOn: ALWAYS_ON[values.alwaysOn ?? -1] ?? settings.alwaysOn,
    brightness: BRIGHTNESS[values.brightness ?? -1] ?? settings.brightness,
  };
}
