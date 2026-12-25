import { inSession, type TimerNotice } from "../data/pomodoro";
import type { LinkReason, LinkState, Phase, SampleData } from "../data/types";
import { coreAddress } from "../state/core";
import type { ClockSwitch } from "../state/standinClock";

const LINKS: readonly LinkState[] = ["ok", "connecting", "pairing", "attention", "unreachable", "off"];
const REASONS: readonly LinkReason[] = ["not_paired", "paired_elsewhere", "agent_unavailable", "pairing_failed", "device_storage"];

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
   * with the track bar selected. `?open=work` starts with that length of the timer open, before a session,
   * and `?preset=1` with the second preset highlighted (they count from 0 too). `open` wins over `preset`, and `preset` over `focus`.
   * With `?freeze=1` they stay.
   */
  focus: { index: number | null; scrubbing: boolean; setting: Phase | null; preset: number | null };
  /** `?undo=skip` keeps the hint "Back to undo" on the timer's screen during a session. Only the hint: with nothing skipped, Back undoes nothing. */
  undo: "skip" | null;
  /**
   * `?clock=unknown` shows the page as it is when nobody knows the time of day, as on the device before
   * a PC has said it: no clock, no date, no end time. `?clock=09:15` makes it that time, on a 24-hour
   * clock, on the day of the frozen page. Left out, the stand-in takes the browser's clock if it can be believed.
   */
  clock: ClockSwitch;
  /**
   * `?core=1` takes the data from the device core that served the page, and `?core=localhost:8765` from
   * the one there, as `ws://<host>/ws`. Left out, the stand-in makes the data up. Null is the stand-in.
   */
  core: string | null;
  /** What the stand-in never does by itself, put over its data by `withSwitches`. */
  data: {
    /** `?link=unreachable` shows how the link stands: connecting, pairing, attention, unreachable, off or ok. */
    link: LinkState | undefined;
    /** `?link=attention&reason=not_paired` says what a person has to do. */
    linkReason: LinkReason | undefined;
    /** `?stale=180` shows readings that stopped coming 180 seconds ago. */
    staleSec: number | undefined;
    /** `?volume=unknown` shows a volume that nobody reported. */
    volumeUnknown: boolean;
    /** `?moment=done` keeps the notice of a changeover up, and `?moment=stop` the Stop question. */
    notice: Exclude<TimerNotice, "summary"> | null;
  };
}

/** Seconds in the address as milliseconds, or undefined when it is not a number above 0. */
function msOf(seconds: string | null): number | undefined {
  const value = Number(seconds ?? "");
  return Number.isFinite(value) && value > 0 ? value * 1000 : undefined;
}

/** The one of these that the address names, if any. */
const oneOf = <T extends string>(all: readonly T[], value: string | null): T | undefined => all.find((one) => one === value);

/** The data as the address wants it seen. Without a switch it is the same object. */
export function withSwitches(data: SampleData, { link, linkReason, staleSec, volumeUnknown, notice }: UrlSwitches["data"]): SampleData {
  let next = data;
  if (link) next = { ...next, pcOn: link === "ok", link, linkReason: link === "attention" ? linkReason : undefined };
  if (staleSec !== undefined) {
    // As state/fromProtocol.ts has it: of a PC not heard for a while only the names are left.
    const gpus = next.stats.gpus.map(({ name }) => ({ name, history: [], load: undefined, usedGb: undefined, totalGb: undefined, watts: undefined }));
    const { pc, cpuThreads } = next.stats;
    const unknown = { cpuLoad: undefined, ramUsedGb: undefined, ramTotalGb: undefined };
    next = { ...next, staleSec, stats: { pc, cpuThreads, ...unknown, cpuHistory: [], ramHistory: [], gpus, engines: [] } };
  }
  if (volumeUnknown) next = { ...next, media: { ...next.media, volume: 0, volumeKnown: false } };
  const { pomodoro } = next;
  if (notice && inSession(pomodoro)) {
    next = { ...next, pomodoro: { ...pomodoro, ...(notice === "stop" ? { confirmStop: true } : { turned: { to: pomodoro.phase, round: pomodoro.round } }) } };
  }
  return next;
}

/** `unknown`, or a time of day as `H:MM` or `HH:MM` on a 24-hour clock. Anything else asks for nothing. */
function clockOf(value: string | null): ClockSwitch {
  if (value === "unknown") return "unknown";
  const [, hours, minutes] = /^(\d{1,2}):(\d{2})$/.exec(value ?? "") ?? [];
  if (hours === undefined || minutes === undefined || Number(hours) > 23 || Number(minutes) > 59) return undefined;
  return { hours: Number(hours), minutes: Number(minutes) };
}

export function readSwitches(search: string, pageHost = ""): UrlSwitches {
  const query = new URLSearchParams(search);
  const index = query.get("focus");
  const preset = query.get("preset");
  const open = query.get("open");
  const moment = query.get("moment");
  const stale = msOf(query.get("stale"));
  return {
    moment,
    gallery: query.get("gallery") === "mascots",
    frozen: query.get("freeze") === "1",
    settingsOpen: query.get("settings") === "1",
    idleMs: msOf(query.get("idle")),
    drowsyMs: msOf(query.get("drowsy")),
    focus: {
      index: index ? Number(index) : null,
      scrubbing: query.get("scrub") === "1",
      setting: open === "work" || open === "break" ? open : null,
      preset: preset ? Number(preset) : null,
    },
    undo: query.get("undo") === "skip" ? "skip" : null,
    clock: clockOf(query.get("clock")),
    core: coreAddress(query.get("core"), pageHost),
    data: {
      link: oneOf(LINKS, query.get("link")),
      linkReason: oneOf(REASONS, query.get("reason")),
      staleSec: stale === undefined ? undefined : Math.floor(stale / 1000),
      volumeUnknown: query.get("volume") === "unknown",
      notice: moment === "done" ? "turn" : moment === "stop" ? "stop" : null,
    },
  };
}
