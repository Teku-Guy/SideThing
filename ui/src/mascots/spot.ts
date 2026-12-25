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
 *   above          on top of the element, feet on its top edge, its middle `shift` of the way along,
 *                  but its body never past either end of an element that is wide enough for it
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
    if (element.width >= size) x = Math.max(element.x - size * EMPTY, Math.min(right - size * (1 - EMPTY), x));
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

/** The bar of tabs along the top of every look ends here, and no buddy stands higher. */
export const UNDER_TABS = 52;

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
 * The first of these that is free; a card near the top of the stage has room only beside it.
 */
export function overlaySpots(under: "volume" | "hold", box: Rect, stage: Size, size: number): { x: number; y: number }[] {
  if (under === "hold") return (["above", "right", "left"] as const).map((at) => spotFor({ stage, element: box, at, shift: 0.86, size }));
  // Not right up to the number: it changes width as it turns, and the buddy would twitch along.
  return [spotFor({ stage, element: { ...box, x: Math.min(box.x - 12, 410) }, at: "left", shift: 0, size })];
}

/** The longest line on one row, in pixels, and the longest row when it takes two. */
export const LINE_MAX = 260;
export const TWO_LINES_MAX = 170;
/** Further from the left edge than this, a line of any length fits to the buddy's left. */
const LINE_ROOM = LINE_MAX + 10;
/** The space between the buddy and its bubble. */
const BUBBLE_GAP = 6;
/** The space the bubble keeps from the edges of the stage. */
const BUBBLE_EDGE = 4;

const meets = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Where the buddy's bubble goes, and on how many lines, or null when there is no place for it.
 * `sizes` is how big it would be on one line and on two, `whole` is false when the line is cut short
 * on one. It goes beside the buddy, towards the middle, then to the other side, then over its head.
 * It never covers `controls`, and covers `words` only when every place does.
 */
export function bubbleSpot({ buddy, size, stage, sizes, whole, controls, words }: { buddy: { x: number; y: number }; size: number; stage: Size; sizes: { one: Size; two: Size }; whole: boolean; controls: readonly Rect[]; words: readonly Rect[] }): { x: number; y: number; lines: 1 | 2 } | null {
  const places = (lines: 1 | 2) => {
    const box = lines === 1 ? sizes.one : sizes.two;
    const beside = buddy.y + size - 28 - box.height;
    const left = { x: buddy.x - BUBBLE_GAP - box.width, y: beside };
    const right = { x: buddy.x + size + BUBBLE_GAP, y: beside };
    const over = { x: Math.max(BUBBLE_EDGE, Math.min(stage.width - box.width - BUBBLE_EDGE, buddy.x + (size - box.width) / 2)), y: buddy.y + size * EMPTY - BUBBLE_EDGE - box.height };
    return [...(buddy.x > LINE_ROOM ? [left, right] : [right, left]), over].map((at) => ({ ...at, width: box.width, height: box.height, lines }));
  };
  const all = [...places(whole ? 1 : 2), ...places(whole ? 2 : 1)].filter(
    (box) => box.x >= 0 && box.y >= 0 && box.x + box.width <= stage.width && box.y + box.height <= stage.height && !controls.some((control) => meets(box, control)));
  const best = all.find((box) => !words.some((word) => meets(box, word))) ?? all[0];
  return best ? { x: Math.round(best.x), y: Math.round(best.y), lines: best.lines } : null;
}
