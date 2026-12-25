import { STAGE_H, STAGE_W } from "../components/Stage";

/** A box on the stage, in stage pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Whether two boxes share any area. Touching edges do not count. */
export const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Whether the buddy may stand above the volume or the hold overlay: only where neither it nor its
 * bubble (`mine`) covers what the overlay is there to show (`theirs`).
 */
export const clearOf = (mine: readonly Box[], theirs: readonly Box[]): boolean =>
  !mine.some((box) => theirs.some((other) => overlaps(box, other)));

/** The card HoldOverlay draws. Low and wide, so that it fits above or beside a tile of any look. */
export const HOLD_CARD = { width: 340, height: 152 };
/** The space the card keeps from the edges of the screen. */
const HOLD_EDGE = 16;
/** The space between the card and the tile or the buddy. */
const HOLD_GAP = 12;

/**
 * Where the hold card goes: clear of the tile being held, because a finger may be on it, and of
 * the buddy, so its worried face is not cut. Above the tile if it fits there, since a hand comes
 * from below, then beside it, and under it only when nothing else is free. Without a tile it is in
 * the middle, or as near to it as the buddy allows. If no place is clear of both, the tile wins.
 */
export function holdCardPlace(buddy: Box | null, tile: Box | null = null): { x: number; y: number } {
  const { width, height } = HOLD_CARD;
  const right = STAGE_W - width - HOLD_EDGE;
  const bottom = STAGE_H - height - HOLD_EDGE;
  const inX = (x: number) => Math.round(Math.max(HOLD_EDGE, Math.min(right, x)));
  const inY = (y: number) => Math.round(Math.max(HOLD_EDGE, Math.min(bottom, y)));
  const middle = { x: (STAGE_W - width) / 2, y: (STAGE_H - height) / 2 };
  const places = [];
  if (tile) {
    const over = tile.y - height - HOLD_GAP;
    const under = tile.y + tile.height + HOLD_GAP;
    const across = inX(tile.x + (tile.width - width) / 2);
    // No lower than the tile's own middle, where the hand is.
    const level = inY(tile.y + tile.height / 2 - height);
    const toLeft = tile.x - width - HOLD_GAP;
    const toRight = tile.x + tile.width + HOLD_GAP;
    for (const x of [across, toLeft, toRight, HOLD_EDGE, right]) places.push({ x: inX(x), y: inY(over) });
    for (const y of [level, inY(tile.y), HOLD_EDGE, bottom]) places.push({ x: inX(toLeft), y }, { x: inX(toRight), y });
    for (const x of [across, HOLD_EDGE, right]) places.push({ x, y: inY(under) });
  } else {
    places.push(middle);
    if (buddy) {
      places.push(
        { x: middle.x, y: inY(buddy.y + buddy.height + HOLD_GAP) },
        { x: middle.x, y: inY(buddy.y - height - HOLD_GAP) },
        { x: right, y: middle.y },
        { x: HOLD_EDGE, y: middle.y },
      );
    }
  }
  const clear = (box: Box | null) => (place: { x: number; y: number }) => !box || !overlaps(box, { ...place, width, height });
  const offTile = places.filter(clear(tile));
  return offTile.find(clear(buddy)) ?? offTile[0] ?? middle;
}
