import type { SampleData } from "../data/types";
import { linkOf, pcName } from "../data/words";
import { anyGpuTooWarm, writing } from "./mood";

type Heard = Pick<SampleData, "media" | "pomodoro" | "stats" | "pcOn" | "link">;

/** With this much of a block left, the buddy mentions it. */
export const SOON_SEC = 5 * 60;

/** What a line about a new track starts with. */
export const TRACK_SIGN = "\u266a";

/**
 * What it says about the timer, which needs no PC. A phase that began by itself has `turned`; one the
 * person skipped to does not, and only a work phase is worth a word then.
 */
function sayAboutTimer({ pomodoro: before }: Heard, { pomodoro: after }: Heard): string | null {
  if (after.state === "summary" && before.state !== "summary") return "Well done!";
  if (after.turned && before.turned?.to !== after.turned.to) return after.turned.to === "break" ? "Nice work!" : "Break's over";
  if (after.state !== "running") return null;
  const same = before.state === "running" && before.phase === after.phase && before.round === after.round;
  if (after.phase === "work" && !same) return "Let's focus";
  return same && before.leftSec > SOON_SEC && after.leftSec <= SOON_SEC ? "5 minutes left" : null;
}

/** What the buddy says when it is tapped, one after another. Each fits the bubble whole. */
export const PET_LINES = ["Hi there!", "That tickles", "Good to see you", "You're doing great", "Need a stretch?"] as const;

/**
 * What the buddy says about a change in the data, if anything: one short line for a moment
 * worth a glance. `before` is the data a moment ago and `after` the data now. Only one thing is
 * said at a time, the most pressing first. A PC that cannot be reached is not said to sleep: only
 * the link state "off" means that. Nor is it "back" from a link that was still being made.
 */
export function sayAbout(before: Heard, after: Heard): string | null {
  const timer = sayAboutTimer(before, after);
  if (!after.pcOn) return before.pcOn && linkOf(after) === "off" ? `${pcName(after.stats.pc)} went to sleep` : timer;
  if (!before.pcOn) return ["off", "unreachable"].includes(linkOf(before)) ? `${pcName(after.stats.pc)} is back` : timer;
  // A changeover and the summary are up right now, so a line about them comes before the machine's.
  if (after.pomodoro.turned || after.pomodoro.state === "summary") {
    if (timer) return timer;
  }
  if (anyGpuTooWarm(after.stats) && !anyGpuTooWarm(before.stats)) return "Running hot";
  if (anyGpuTooWarm(before.stats) && !anyGpuTooWarm(after.stats)) return "Cooled down";
  const were = writing(before.stats), are = writing(after.stats);
  const stopped = were.find((name) => !are.includes(name));
  if (stopped) return `${stopped} is done`;
  const started = are.find((name) => !were.includes(name));
  if (started) return `${started} is on it`;
  if (timer) return timer;
  if (after.media.title && after.media.title !== before.media.title) return `${TRACK_SIGN} ${after.media.title}`;
  return null;
}
