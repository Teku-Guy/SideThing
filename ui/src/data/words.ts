import { known, listOf } from "./odd";
import type { LinkReason, LinkState, SampleData, Stats } from "./types";

/**
 * The one vocabulary. The same fact is written with the same words on every look and in every
 * moment, so a word that appears on more than one screen lives here and nowhere else.
 */

/** A figure nobody reported, or one that makes no sense. An en dash, never "0". */
export const UNKNOWN = "–";

/** A deck tile that has run. */
export const DONE = "Done";
/** A deck tile that is running now. */
export const WORKING = "Working…";
/** A deck tile whose action failed. */
export const DIDNT_WORK = "Didn't work";
/** A deck tile that only runs after a full hold, and has not run. */
export const HOLD_TO_RUN = "Hold to run";

/** An engine that is stopped. */
export const NOT_RUNNING = "Not running";
/** An engine that is up and not writing, and a timer with no session. */
export const READY = "Ready";

/** After the PC's name when it cannot be reached: "Desktop is asleep or off". */
export const PC_AWAY = "is asleep or off";

/** The link to the PC has no result yet, so nobody knows whether the PC is on. */
export const CONNECTING = "Connecting…";

/** The two kinds of phase. */
export const WORK = "Work";
export const BREAK = "Break";
/** A phase stopped part way. */
export const PAUSED = "Paused";
/** A phase that is counting down with no end time known. */
export const RUNNING = "Running";
/** What the Deck greets with when nobody knows the time of day. `greetingAt()` in `clock.ts` writes it. */
export const HELLO = "Hello";
/** The person stopped the session. */
export const SESSION_DONE = "Session done";

/** The names of the timer's three presets. */
export const CLASSIC = "Classic";
export const LONG_FOCUS = "Long focus";
export const SHORT = "Short";

/** Under the two lengths, before a session: what Start will do. */
export const REPEATS = "Repeats until you stop";
/** The break, turned off: the work length runs once. */
export const OFF = "Off";
/** Work, turned below its shortest: a stopwatch. Two words, so that a look sets the first as large as a figure and the second as small as a unit. */
export const NO_LIMIT = "No limit";
export const COUNTDOWN = "Timer";
export const STOPWATCH = "Stopwatch";
export const RUNS_ONCE = "Runs once, then stops";
export const COUNTS_UP = "Counts up until you stop";
export const TIME_UP = "Time's up";
export const STOPPED = "Stopped";
/** Before a session, with the highlight on Start. */
export const TURN_TO_CHOOSE = "Turn to choose · press to start";
/** Before a session, with the highlight on a length. */
export const PRESS_TO_CHANGE = "Press to change";
/** Before a session, with the highlight on a preset. */
export const PRESS_TO_USE = "Press to use";
/** While the dial sets a length. */
export const TURN_TO_SET = "Turn to set · press to keep";
/** For a few seconds after a phase was skipped. */
export const BACK_TO_UNDO = "Back to undo";
/** In place of "Volume 60%" when nobody reported it. */
export const VOLUME_UNKNOWN = "Volume not known";

/** What plays has no end, such as a radio stream. In place of a position and a length. */
export const LIVE = "Live";
/** No track. */
export const NOTHING_PLAYING = "Nothing playing";
/** A deck, or a page of it, with nothing on it. */
export const NO_TILES = "No tiles yet";
/** The PC sends its stats and named no engine. */
export const NO_ENGINES = "No AI engine found";
/** The PC has sent nothing, or nothing for a while, so nobody knows which engines it has. */
export const ENGINES_NOT_YET = "Waiting for the PC";

/** What to call the PC when it has not said its name yet. */
export const YOUR_PC = "Your PC";

/** The PC's name for a sentence: its own name, or "Your PC" while that is unknown. */
export function pcName(name: string | undefined | null): string {
  const text = typeof name === "string" ? name.trim() : "";
  return text === "" ? YOUR_PC : text;
}

/** How hidden things are counted, the same on every look: "+2 more GPUs", "+1 more engine", "+12 more tiles". */
export function moreOf(count: number, one: string, many: string = `${one}s`): string {
  return `+${count} more ${count === 1 ? one : many}`;
}

/** What to write in place of the engines when there are none to list. "" when there are some. */
export function enginesLine(stats: Pick<Stats, "engines" | "gpus" | "cpuLoad" | "ramUsedGb">): string {
  if (listOf(stats.engines).length > 0) return "";
  const heard = known(stats.cpuLoad) !== undefined || known(stats.ramUsedGb) !== undefined || listOf(stats.gpus).some((gpu) => known(gpu?.load) !== undefined);
  return heard ? NO_ENGINES : ENGINES_NOT_YET;
}

/** The top of a temperature's range. */
const TEMP_MAX = 150;

/** A temperature: "84°". "" when it is not known. */
export function degrees(tempC: number | undefined): string {
  const value = known(tempC, TEMP_MAX);
  return value === undefined ? "" : `${Math.round(value)}°`;
}

/** A length of time: "50 min", "2 h", "3 h 10 min". "–" when it is not known, which a length of 0 is too. */
export function blockLengthText(minutes: number | undefined): string {
  const whole = Math.round(known(minutes) ?? 0);
  if (whole === 0) return UNKNOWN;
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return [hours > 0 && `${hours} h`, rest > 0 && `${rest} min`].filter(Boolean).join(" ");
}

/** How the link stands: what the source said, or else what `pcOn` means by itself. */
export function linkOf(data: Pick<SampleData, "link" | "pcOn">): LinkState {
  return data.link ?? (data.pcOn ? "ok" : "off");
}

/** What PROTOCOL.md says to show for each reason, and what to do about it. */
const REASONS: Record<LinkReason, { line: string; help: string }> = {
  not_paired: { line: "Not paired with this PC", help: "Run side-agent-setup pair on the PC" },
  paired_elsewhere: { line: "This PC does not hold the device's token", help: "Run side-agent-setup unpair, then pair, on the PC" },
  agent_unavailable: { line: "The PC's agent cannot read its settings", help: "Its log on the PC says why" },
  pairing_failed: { line: "Pairing did not finish on the PC", help: "Its log on the PC says why" },
  device_storage: { line: "The device cannot read or save its pairing", help: "The log on the device says why" },
};

/**
 * One line about the link, as PROTOCOL.md says to show it: "Desktop is asleep or off" only when that
 * is known, "Desktop is offline" when there is just no link. "" for `ok` and `connecting`, where the
 * protocol says to show nothing: do not write that the PC is off then.
 */
export function linkLine(link: LinkState, pc: string | undefined, reason?: LinkReason): string {
  switch (link) {
    case "ok":
    case "connecting":
      return "";
    case "pairing":
      return "Pair with this PC?";
    case "attention":
      return reason ? REASONS[reason].line : `${pcName(pc)} needs your attention`;
    case "unreachable":
      return `${pcName(pc)} is offline`;
    case "off":
      return `${pcName(pc)} ${PC_AWAY}`;
  }
}

/** The quieter line under `linkLine()`: what to do, or what comes back. "" when there is nothing to add. */
export function linkHelp(link: LinkState, reason?: LinkReason): string {
  if (link === "attention") return reason ? REASONS[reason].help : "";
  if (link === "off") return "Music, stats and the Deck return when it wakes";
  return link === "unreachable" ? "Music, stats and the Deck return when it is back" : "";
}

/** How old the last stats are: "Last seen 12 s ago", "Last seen 3 min ago". "" while they are fresh (`staleSec` is not set). */
export function lastSeen(staleSec: number | undefined): string {
  const sec = known(staleSec);
  if (sec === undefined) return "";
  return `Last seen ${sec < 60 ? `${Math.floor(sec)} s` : blockLengthText(Math.floor(sec / 60))} ago`;
}

/** The pairing prompt: a PC asks, and only a press on the device says yes. `pc` is the name the core gives it, such as "desktop". */
export function pairQuestion(pc: string | undefined | null, replaces: boolean): { title: string; line: string; waiting: string; stuck: string; no: string; yes: string } {
  const text = typeof pc === "string" ? pc.trim() : "";
  const name = text === "" ? "this PC" : text.charAt(0).toUpperCase() + text.slice(1);
  return {
    title: `Pair with ${name}?`,
    line: replaces ? `This replaces the pairing the device has for ${name} now.` : `${name} will be able to show its music and stats here, and run the Deck.`,
    waiting: "Pairing…",
    stuck: "Not accepted. Pairing has to be answered on the device itself.",
    no: "Not now",
    yes: "Pair",
  };
}
