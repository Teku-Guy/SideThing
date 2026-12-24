/** Where along a bar a finger is, 0 at its left end and 1 at its right. A bar with no width gives null. */
export function shareAlong(x: number, bar: { left: number; width: number }): number | null {
  if (!Number.isFinite(x) || !(bar.width > 0)) return null;
  return Math.max(0, Math.min(1, (x - bar.left) / bar.width));
}
