import { LOOKS } from "../looks/ids";
import { buddyFor } from "../mascots/buddy";
import { MASCOTS } from "../mascots/registry";
import { ALWAYS_ON, BRIGHTNESS, BUDDIES, BUDDY_SHOWS, BUDDY_VERSIONS, DEFAULTS, type Brightness, type Mode, type Settings } from "../settings";
import { hasWork, isSwitch, type PageState, type Row } from "./model";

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
 * The darkest the Settings page itself gets. It has to stay readable under the finger that sets the
 * brightness, so below this it no longer follows.
 */
const DARKEST_PAGE: Brightness = 30;

/** How bright the screen is while Settings is open, for the brightness that is set. */
export function pageBrightness(brightness: Brightness): Brightness {
  return brightness < DARKEST_PAGE ? DARKEST_PAGE : brightness;
}

/** The rows that change nothing you can see on the screens while Buddies is off. */
export function needsBuddies(row: Row): boolean {
  return row.id === "buddy" || row.id === "buddyVersion";
}

/** What a press, a turn and Back do right now, as one line. It promises an undo only when there is one. */
export function helpLine(row: Row, state: PageState): string {
  if (state.mode === "list") {
    if (row.opens === "confirm") return hasWork(row, state.values) ? "Turn · press to reset · Back to close" : "Turn to move · Back to close";
    return `Turn · press to ${isSwitch(row) ? "switch" : row.opens === "page" ? "open" : "change"} · Back to close`;
  }
  if (row.opens === "page") return "Turn to point · press to choose · Back to leave it as it was";
  if (row.opens === "confirm") return "Press again to reset · Back to cancel";
  // The Back button on the screen keeps the value, so this names the other one.
  return state.values[row.id] === state.was ? "Turn to change · press when done" : "Press to keep · Back by the dial to undo";
}

const BUDDIES_OFF = "Buddies is off, so you will not see it on your screens yet.";

/**
 * The rows of the Settings page. Look opens its own page, because seeing every look together
 * helps; Mode and Buddies switch on one press, and the other short rows change in place.
 * Reset settings puts every row above it back to the defaults in `settings.ts`. The screen and the
 * effects level have no row, so they stay.
 */
export const ROWS: readonly Row[] = [
  { id: "look", label: "Look", options: LOOKS.map((look) => look.name), opens: "page", about: () => "How every screen is drawn: its layout, colours and type." },
  { id: "mode", label: "Mode", options: ["Dark", "Light"], opens: "inline", about: () => "Dark is easy on the eyes at night. Light is easier to read in a bright room." },
  {
    id: "buddyShows",
    label: "Buddies",
    options: BUDDY_SHOWS.map((value) => BUDDY_SHOWS_NAMES[value]),
    opens: "inline",
    about: () => "Shows a small character on your screens that reacts to the music, the timer and the PC.",
  },
  {
    id: "buddy",
    label: "Buddy",
    options: BUDDIES.map((buddy) => (buddy === "auto" ? "Match the look" : MASCOTS[buddy].name)),
    opens: "page",
    about: (values) => (buddiesOn(values) ? "Which character it is. Match the look picks the one made for each look." : `Which character it is. ${BUDDIES_OFF}`),
  },
  {
    id: "buddyVersion",
    label: "Buddy version",
    options: ["First", "Second", "Third"],
    opens: "inline",
    // The versions are named after what they are: "Columns", "Stones", "Volcano".
    says: (option, values) => MASCOTS[mascotOf({ ...values, buddyVersion: option })].vname,
    about: (values) => `Every character is drawn in three ways, and this picks one.${buddiesOn(values) ? "" : ` ${BUDDIES_OFF}`}`,
  },
  {
    id: "alwaysOn",
    label: "Always-on",
    options: ALWAYS_ON.map((value) => ALWAYS_ON_NAMES[value]),
    opens: "inline",
    about: (values) => {
      const after = ALWAYS_ON[values.alwaysOn ?? -1];
      if (after === "off") return "Your screen stays as it is, however long you leave it alone.";
      return `Shows a dim clock${buddiesOn(values) ? " and your buddy" : ""} once nobody has touched it for ${after === "1min" ? "a minute" : "5 minutes"}.`;
    },
  },
  {
    id: "brightness",
    label: "Brightness",
    options: BRIGHTNESS.map((step) => `${step}%`),
    opens: "inline",
    clamps: true,
    about: (values) =>
      (BRIGHTNESS[values.brightness ?? -1] ?? 100) < DARKEST_PAGE
        ? `How bright every screen is. This page stays at ${DARKEST_PAGE}% so you can read it. The others go darker.`
        : "How bright every screen is.",
  },
  {
    id: "reset",
    label: "Reset settings",
    options: [],
    opens: "confirm",
    restores: valuesOf(DEFAULTS),
    says: (_, values) => (atDefaults(values) ? "All default" : ""),
    about: (values) => (atDefaults(values) ? "Every row above is as it came, so there is nothing to reset." : "Puts every row above back to how it came."),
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
