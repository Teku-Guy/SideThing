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
