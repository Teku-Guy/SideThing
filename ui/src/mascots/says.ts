import type { SampleData } from "../data/types";
import { linkOf, pcName } from "../data/words";
import { anyGpuTooWarm, writing } from "./mood";

type Heard = Pick<SampleData, "media" | "pomodoro" | "stats" | "pcOn" | "link">;

/** With this much of a block left, the buddy mentions it. */
export const SOON_SEC = 5 * 60;

/** What a line about a new track starts with. */
export const TRACK_SIGN = "\u266a";

/** What the buddy says when it is tapped, one after another. Each fits the bubble whole. */
export const PET_LINES = ["Hi there!", "That tickles", "Good to see you", "You're doing great", "Need a stretch?"] as const;

/**
 * What the buddy says about a change in the data, if anything: one short line for a moment
 * worth a glance. `before` is the data a moment ago and `after` the data now. Only one thing is
 * said at a time, the most pressing first. A PC that cannot be reached is not said to sleep: only
 * the link state "off" means that. Nor is it "back" from a link that was still being made.
 */
export function sayAbout(before: Heard, after: Heard): string | null {
  if (!after.pcOn) return before.pcOn && linkOf(after) === "off" ? `${pcName(after.stats.pc)} went to sleep` : null;
  if (!before.pcOn) return ["off", "unreachable"].includes(linkOf(before)) ? `${pcName(after.stats.pc)} is back` : null;
  const kindOf = (index: number) => after.pomodoro.blocks[index]?.kind;
  const { finished } = after.pomodoro;
  if (finished !== undefined && before.pomodoro.finished === undefined && kindOf(finished) !== "break") return "Nice work!";
  if (anyGpuTooWarm(after.stats) && !anyGpuTooWarm(before.stats)) return "Running hot";
  if (anyGpuTooWarm(before.stats) && !anyGpuTooWarm(after.stats)) return "Cooled down";
  const were = writing(before.stats), are = writing(after.stats);
  const stopped = were.find((name) => !are.includes(name));
  if (stopped) return `${stopped} is done`;
  const started = are.find((name) => !were.includes(name));
  if (started) return `${started} is on it`;
  if (after.pomodoro.running && !before.pomodoro.running && kindOf(after.pomodoro.current) !== "break") return "Let's focus";
  const left = after.pomodoro.leftSec;
  if (after.pomodoro.running && before.pomodoro.current === after.pomodoro.current && before.pomodoro.leftSec > SOON_SEC && left <= SOON_SEC) return "5 minutes left";
  if (after.media.title && after.media.title !== before.media.title) return `${TRACK_SIGN} ${after.media.title}`;
  return null;
}
