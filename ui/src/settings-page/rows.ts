import { LOOKS } from "../looks/ids";
import { ALWAYS_ON, BRIGHTNESS, type Settings } from "../settings";
import type { Row } from "./model";

const MODES = ["dark", "light"] as const;
const ALWAYS_ON_NAMES: Record<(typeof ALWAYS_ON)[number], string> = { off: "Off", "1min": "After 1 min", "5min": "After 5 min" };

/**
 * The rows of the Settings page. Look opens its own page, because seeing every look together
 * helps; the short rows change in place. Buddy rows join when the mascots are built.
 */
export const ROWS: readonly Row[] = [
  { id: "look", label: "Look", options: LOOKS.map((look) => look.name), opens: "page" },
  { id: "mode", label: "Mode", options: ["Dark", "Light"], opens: "inline" },
  { id: "alwaysOn", label: "Always-on", options: ALWAYS_ON.map((value) => ALWAYS_ON_NAMES[value]), opens: "inline" },
  { id: "brightness", label: "Brightness", options: BRIGHTNESS.map((step) => `${step}%`), opens: "inline", clamps: true },
];

/** Which option of each row the settings stand at. */
export function valuesOf(settings: Settings): Record<string, number> {
  return {
    look: LOOKS.findIndex((look) => look.id === settings.look),
    mode: MODES.indexOf(settings.mode),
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
    alwaysOn: ALWAYS_ON[values.alwaysOn ?? -1] ?? settings.alwaysOn,
    brightness: BRIGHTNESS[values.brightness ?? -1] ?? settings.brightness,
  };
}
