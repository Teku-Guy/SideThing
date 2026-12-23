import type { Media } from "./types";

/** A track time as the screens write one: "1:48", "4:12". Odd input reads as "0:00". */
export function trackClock(sec: number): string {
  const whole = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** How far through the track playback is, 0 to 1. Unknown or endless lengths read as 0. */
export function playedShare(media: Pick<Media, "positionSec" | "durationSec">): number {
  const known = Number.isFinite(media.positionSec) && Number.isFinite(media.durationSec) && media.durationSec > 0;
  return known ? Math.max(0, Math.min(1, media.positionSec / media.durationSec)) : 0;
}
