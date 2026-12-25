import type { SpotPlace } from "../mascots/spot";

/** The corner of a round dial that a clockwise sweep of `share` (0 to 1, from the top) has reached. */
export function dialCorner(share: number): SpotPlace {
  return share < 0.25 ? "top-right" : share < 0.5 ? "bottom-right" : share < 0.75 ? "bottom-left" : "top-left";
}
