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
