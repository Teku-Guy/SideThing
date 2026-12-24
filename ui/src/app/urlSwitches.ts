/** What the address asks of the app itself. The data's own switches are read in state/playback.ts. */
export interface UrlSwitches {
  /** `?moment=vol` keeps one moment on screen, for screenshots and for compare.mjs. */
  moment: string | null;
  /** `?gallery=mascots` shows the mascots on their own. */
  gallery: boolean;
  /** `?freeze=1` stops the clock, so a screenshot shows the same moment every time. */
  frozen: boolean;
  /** `?settings=1` starts with Settings open. */
  settingsOpen: boolean;
  /** `?idle=3` makes the always-on display take over after three seconds. Left out, the setting decides. */
  idleMs: number | undefined;
  /** `?drowsy=2` makes the buddy doze after two seconds. */
  drowsyMs: number | undefined;
  /**
   * `?focus=2` starts with the third tile or control highlighted (they count from 0), and `?scrub=1`
   * with the track bar selected. With `?freeze=1` they stay.
   */
  focus: { index: number | null; scrubbing: boolean };
}

/** Seconds in the address as milliseconds, or undefined when it is not a number above 0. */
function msOf(seconds: string | null): number | undefined {
  const value = Number(seconds ?? "");
  return Number.isFinite(value) && value > 0 ? value * 1000 : undefined;
}

export function readSwitches(search: string): UrlSwitches {
  const query = new URLSearchParams(search);
  const index = query.get("focus");
  return {
    moment: query.get("moment"),
    gallery: query.get("gallery") === "mascots",
    frozen: query.get("freeze") === "1",
    settingsOpen: query.get("settings") === "1",
    idleMs: msOf(query.get("idle")),
    drowsyMs: msOf(query.get("drowsy")),
    focus: { index: index ? Number(index) : null, scrubbing: query.get("scrub") === "1" },
  };
}
