import type { AlwaysOn, Brightness } from "../settings";

/** How long the screen waits untouched before the always-on display takes over. Null is never. */
export function alwaysOnDelayMs(setting: AlwaysOn): number | null {
  if (setting === "1min") return 60_000;
  if (setting === "5min") return 300_000;
  return null;
}

/** True once nothing has been touched for the delay. */
export function isIdle(lastInput: number, now: number, delayMs: number | null): boolean {
  return delayMs !== null && Number.isFinite(now - lastInput) && now - lastInput >= delayMs;
}

/**
 * How dark the layer over the screen is for a brightness setting, 0 (clear) to 0.75. The
 * lowest setting still leaves the screen readable. On the device the backlight should do this
 * instead (guess: not tried), so this layer is the stand-in.
 */
export function dimOpacity(brightness: Brightness): number {
  const share = Math.max(0, Math.min(1, (100 - brightness) / 90));
  return Math.round(share * 75) / 100;
}

/** A clock time as the always-on display writes it: "2:32 PM". */
export function clockTime(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return "";
  return `${hours % 12 === 0 ? 12 : hours % 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

/** A date as the PC-off screen writes it: "Wednesday, December 23". */
export function dateLine(date: Date): string {
  const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][date.getDay()];
  const month = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][date.getMonth()];
  return day && month ? `${day}, ${month} ${date.getDate()}` : "";
}
