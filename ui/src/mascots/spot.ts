/** Where on a marked element the buddy stands. `above` is what a screen gets if it does not say. */
export const SPOT_PLACES = ["above", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"] as const;
export type SpotPlace = (typeof SPOT_PLACES)[number];

export interface Size {
  width: number;
  height: number;
}
export interface Rect extends Size {
  x: number;
  y: number;
}

/** How far down its square picture a mascot's feet are: the middle of the shadow it stands on. */
export const FEET = 218 / 240;

/** Reads `data-buddy-at`. Anything that is not a place is `above`. */
export const placeOf = (text: string | undefined): SpotPlace => SPOT_PLACES.find((place) => place === text) ?? "above";

/** Reads `data-buddy-shift`: 0 to 1, and the middle if it is missing or not a number. */
export function shiftOf(text: string | undefined): number {
  const shift = text?.trim() ? Number(text) : NaN;
  return Number.isFinite(shift) ? Math.max(0, Math.min(1, shift)) : 0.5;
}

/**
 * The top left corner of the buddy's square when it stands at a marked element, in whole stage
 * pixels and always fully on the stage.
 *
 *   above          on top of the element, feet on its top edge, its middle `shift` of the way along
 *   left, right    beside the element, feet level with its bottom edge
 *   top-left, ...  inside that corner of the element
 */
export function spotFor({ stage, element, at, shift, size }: { stage: Size; element: Rect; at: SpotPlace; shift: number; size: number }): { x: number; y: number } {
  const right = element.x + element.width;
  const bottom = element.y + element.height;
  let x: number;
  let y: number;
  if (at === "above") {
    x = element.x + element.width * shift - size / 2;
    y = element.y - size * FEET;
  } else if (at === "left" || at === "right") {
    x = at === "left" ? element.x - size : right;
    y = bottom - size * FEET;
  } else {
    x = at.endsWith("left") ? element.x : right - size;
    y = at.startsWith("top") ? element.y : bottom - size;
  }
  const within = (value: number, room: number) => Math.round(Math.max(0, Math.min(room - size, value)));
  return { x: within(x, stage.width), y: within(y, stage.height) };
}

/** A mascot does not fill its square: this share of it is empty at each side, and above its head. */
const EMPTY = 0.1;
/** Left free between the buddy and whatever it walks up to, in pixels. */
const GAP = 4;

/** The part of a buddy's square that hides what is behind it. */
const bodyOf = ({ x, y }: { x: number; y: number }, size: number): Rect => ({ x: x + size * EMPTY, y: y + size * EMPTY, width: size * (1 - 2 * EMPTY), height: size * (FEET - EMPTY) });

/**
 * How far the buddy can walk `way` from its place without covering any of `things`, the words and
 * controls on the screen, at most `want` pixels. What it already stands on or in front of does not
 * hold it back. On top of an element (`ledge`) its middle also stays over that element.
 */
export function roomToWalk({ from, size, way, want, things, ledge }: { from: { x: number; y: number }; size: number; way: "left" | "right"; want: number; things: readonly Rect[]; ledge?: Rect }): number {
  const body = bodyOf(from, size);
  let room = want;
  if (ledge) room = Math.min(room, way === "left" ? from.x + size / 2 - ledge.x : ledge.x + ledge.width - from.x - size / 2);
  for (const thing of things) {
    if (thing.y >= body.y + body.height || thing.y + thing.height <= body.y) continue;
    const gap = way === "left" ? body.x - (thing.x + thing.width) : thing.x - (body.x + body.width);
    // Less than nothing between them: it is under or behind the buddy already, or on its other side.
    if (gap >= 0) room = Math.min(room, gap - GAP);
  }
  return Math.max(0, Math.floor(room));
}

/**
 * Where the buddy goes while an overlay is up that would hide it or be hidden by it: onto the top
 * edge of the card of a hold, or beside the big number of the volume, where the wash is solid.
 */
export function overlaySpot(under: "volume" | "hold", box: Rect, stage: Size, size: number): { x: number; y: number } {
  if (under === "hold") return spotFor({ stage, element: box, at: "above", shift: 0.86, size });
  // Not right up to the number: it changes width as it turns, and the buddy would twitch along.
  return spotFor({ stage, element: { ...box, x: Math.min(box.x - 12, 410) }, at: "left", shift: 0, size });
}
