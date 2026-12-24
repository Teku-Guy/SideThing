import type { SampleData } from "../data/types";
import { HOT_C } from "./mood";

type Heard = Pick<SampleData, "media" | "pomodoro" | "stats" | "pcOn">;

/** With this much of a block left, the buddy mentions it. */
export const SOON_SEC = 5 * 60;

/** What the buddy says when it is tapped, one after another. Each fits the bubble whole. */
export const PET_LINES = ["Hi there!", "That tickles", "Good to see you", "You're doing great", "Need a stretch?"] as const;

/**
 * What the buddy says about a change in the data, if anything: one short line for a moment
 * worth a glance. `before` is the data a moment ago and `after` the data now. Only one thing is
 * said at a time, the most pressing first.
 */
export function sayAbout(before: Heard, after: Heard): string | null {
  if (!after.pcOn) return before.pcOn ? `${after.stats.pc} went to sleep` : null;
  if (!before.pcOn) return `${after.stats.pc} is back`;
  const kindOf = (index: number) => after.pomodoro.blocks[index]?.kind;
  const { finished } = after.pomodoro;
  if (finished !== undefined && before.pomodoro.finished === undefined && kindOf(finished) !== "break") return "Nice work!";
  const hot = (data: Heard) => data.stats.gpus.some((gpu) => (gpu.tempC ?? 0) >= HOT_C);
  if (hot(after) && !hot(before)) return "Running hot";
  if (hot(before) && !hot(after)) return "Cooled down";
  const writing = (data: Heard) => data.stats.engines.filter((engine) => engine.running && (engine.tokensPerSec ?? 0) > 0).map((engine) => engine.name);
  const stopped = writing(before).find((name) => !writing(after).includes(name));
  if (stopped) return `${stopped} is done`;
  const started = writing(after).find((name) => !writing(before).includes(name));
  if (started) return `${started} is on it`;
  if (after.pomodoro.running && !before.pomodoro.running && kindOf(after.pomodoro.current) !== "break") return "Let's focus";
  const left = after.pomodoro.leftSec;
  if (after.pomodoro.running && before.pomodoro.current === after.pomodoro.current && before.pomodoro.leftSec > SOON_SEC && left <= SOON_SEC) return "5 minutes left";
  if (after.media.title && after.media.title !== before.media.title) return `\u266a ${after.media.title}`;
  return null;
}
