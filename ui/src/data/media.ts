import { textOf } from "./odd";
import type { Media } from "./types";
import { UNKNOWN } from "./words";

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

/**
 * A time that may run past an hour: "4:12", and from one hour up "1:23:45". For the track clocks,
 * where a mix or a podcast is long. Odd input reads as "0:00".
 */
export function longClock(sec: number): string {
  const whole = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  if (whole < 3600) return trackClock(whole);
  return `${Math.floor(whole / 3600)}:${trackClock(whole % 3600).padStart(5, "0")}`;
}

/** True when there is a track to show, playing or paused. A title that is missing or only spaces is no track. */
/**
 * Where the page fetches a cover: the core the page talks to. `?core=1`, or no core at all, is the
 * address the page came from, so the path stands as it is; `?core=<host:port>` is that host.
 */
export function coverUrl(art: string, search: string): string {
  const core = new URLSearchParams(search).get("core");
  const elsewhere = core !== null && /^[A-Za-z0-9.-]+(:\d{1,5})?$|^\[[0-9A-Fa-f:]+\](:\d{1,5})?$/.test(core) && !/^[01]$/.test(core);
  return elsewhere ? `http://${core}${art}` : art;
}

export function hasTrack(media: Pick<Media, "title">): boolean {
  return textOf(media.title) !== "";
}

/**
 * True when what plays has no end, such as a radio stream: the length is 0, negative or not a
 * number. There is then no position to draw and no length to write. With no track at all this is
 * also true, so ask `hasTrack()` first.
 */
export function isLive(media: Pick<Media, "durationSec">): boolean {
  return !(Number.isFinite(media.durationSec) && media.durationSec > 0);
}

/**
 * Where the music plays: "Spotify · Desktop", or "Desktop · Spotify" with the device first. A part
 * that is empty is left out together with its dot, and with neither the line is "".
 */
export function sourceLine(media: Pick<Media, "app" | "device">, first: "app" | "device" = "app"): string {
  const parts = [textOf(media.app), textOf(media.device)];
  return (first === "app" ? parts : parts.reverse()).filter(Boolean).join(" · ");
}

/** The volume in words: "60%", and "–" when nobody reported it. */
export function volumeText(media: Pick<Media, "volume" | "volumeKnown">): string {
  if (media.volumeKnown === false || !Number.isFinite(media.volume)) return UNKNOWN;
  return `${Math.round(Math.max(0, Math.min(1, media.volume)) * 100)}%`;
}

/**
 * How to set a title: up to `max` characters on one line at the big size, anything longer on two
 * lines at the smaller one. The sizes are whatever the look uses for them, px or class names. An
 * empty title takes one line. It counts characters, not widths, so choose `max` for wide letters.
 */
export function titleSize<Size>(
  title: string,
  { oneLine, twoLine, max }: { oneLine: Size; twoLine: Size; max: number },
): { size: Size; lines: 1 | 2 } {
  const length = [...textOf(title)].length;
  return length === 0 || length <= max ? { size: oneLine, lines: 1 } : { size: twoLine, lines: 2 };
}
