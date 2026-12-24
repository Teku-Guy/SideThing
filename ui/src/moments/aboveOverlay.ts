import { STAGE_H, STAGE_W } from "../components/Stage";

/** A box on the stage, in stage pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The volume arc drawn by VolumeOverlay: a circle, the ends of the arc on it, and half the stroke. */
const ARC = { x: 840.1, y: 240, radius: 190, top: 94.5, bottom: 385.5, halfStroke: 7 };

/** Points along the middle of the arc, a few pixels apart. */
const ARC_POINTS = Array.from({ length: 61 }, (_, i) => {
  const y = ARC.top + ((ARC.bottom - ARC.top) * i) / 60;
  return { x: ARC.x - Math.sqrt(ARC.radius ** 2 - (y - ARC.y) ** 2), y };
});

/** Whether two boxes share any area. Touching edges do not count. */
export const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Whether a box covers any part of the volume arc. */
export const onVolumeArc = (box: Box): boolean =>
  ARC_POINTS.some(
    ({ x, y }) =>
      x > box.x - ARC.halfStroke && x < box.x + box.width + ARC.halfStroke && y > box.y - ARC.halfStroke && y < box.y + box.height + ARC.halfStroke,
  );

/**
 * Whether the buddy may stand above the volume or the hold overlay: only where neither it nor its
 * bubble (`mine`) covers what the overlay is there to show (`theirs`, and the arc for the volume).
 */
export const clearOf = (mine: readonly Box[], theirs: readonly Box[], volume: boolean): boolean =>
  !mine.some((box) => (volume && onVolumeArc(box)) || theirs.some((other) => overlaps(box, other)));

/** The card HoldOverlay draws. */
export const HOLD_CARD = { width: 380, height: 272 };
/** The space the card keeps from the edges of the screen. */
const HOLD_EDGE = 16;
/** The space between the card and the buddy. */
const HOLD_GAP = 8;

/**
 * Where the hold card goes: the middle of the screen, unless that would cut the buddy. Then it
 * moves down until it is under the buddy, or else to the right or the left of it. If it fits
 * nowhere clear it stays in the middle.
 */
export function holdCardPlace(buddy: Box | null): { x: number; y: number } {
  const { width, height } = HOLD_CARD;
  const middle = { x: (STAGE_W - width) / 2, y: (STAGE_H - height) / 2 };
  if (!buddy) return middle;
  const clear = (place: { x: number; y: number }) => !overlaps(buddy, { ...place, width, height });
  const places = [
    middle,
    { x: middle.x, y: buddy.y + buddy.height + HOLD_GAP },
    { x: STAGE_W - width - HOLD_EDGE, y: middle.y },
    { x: HOLD_EDGE, y: middle.y },
  ];
  return places.find((place) => place.y + height <= STAGE_H - HOLD_EDGE && clear(place)) ?? middle;
}
