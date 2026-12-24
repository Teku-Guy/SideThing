import type { SpotPlace } from "../mascots/spot";

/**
 * Where the fill of a row of bars ends, in px from the row's left edge. The row is `width` px
 * wide and shares it out by `lengths`, with `gap` px between the bars; `spent` (0 to 1) of the
 * bar at `current` is full. The buddy uses it to walk level with the fill along another edge,
 * on the looks where the big time stands on the bars themselves.
 */
export function fillEnd({ lengths, current, spent, width, gap }: { lengths: number[]; current: number; spent: number; width: number; gap: number }): number {
  const total = lengths.reduce((sum, length) => sum + length, 0);
  // A row with nothing to share out is walked as one bar.
  if (!(total > 0)) return width * spent;
  // Past the last bar drawn: the end of the row.
  if (current >= lengths.length) return width;
  const room = width - gap * (lengths.length - 1);
  const before = lengths.slice(0, current).reduce((sum, length) => sum + length, 0);
  return gap * current + (room * (before + spent * (lengths[current] ?? 0))) / total;
}

/** The corner of a round dial that a clockwise sweep of `share` (0 to 1, from the top) has reached. */
export function dialCorner(share: number): SpotPlace {
  return share < 0.25 ? "top-right" : share < 0.5 ? "bottom-right" : share < 0.75 ? "bottom-left" : "top-left";
}
