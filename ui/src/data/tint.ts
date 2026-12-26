/**
 * The colour a cover gives the screen around it: one colour, as "r g b", worked out from a small
 * copy of the picture. Pure, so it is tested without a browser; `app/useCoverTint.ts` gets the pixels.
 */

/** Pixels as a canvas gives them: red, green, blue and alpha, one after the other. */
export type Pixels = ArrayLike<number>;

/**
 * The colour that stands for these pixels. Vivid pixels count for more than grey ones, so a cover
 * with a red rose on black comes out red and not dark grey; very dark and very bright ones count for
 * little, because black bars and white borders say nothing about a cover. The answer is then brought
 * to a middling brightness, since the looks darken or lighten it themselves. A picture with no colour
 * in it gives a grey. Null when there is nothing to go by.
 */
export function coverTint(pixels: Pixels): string | null {
  let red = 0;
  let green = 0;
  let blue = 0;
  let weight = 0;
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    const [r, g, b, a] = [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!, pixels[at + 3]!];
    if (a < 128) continue;
    const high = Math.max(r, g, b);
    const low = Math.min(r, g, b);
    const vivid = high === 0 ? 0 : (high - low) / high;
    const light = (high + low) / 510;
    // 0 at black and at white, 1 in between.
    const middling = 1 - Math.abs(light - 0.5) * 2;
    const counts = 0.05 + vivid * vivid * (0.25 + middling);
    red += r * counts;
    green += g * counts;
    blue += b * counts;
    weight += counts;
  }
  if (weight === 0) return null;
  const mean = [red / weight, green / weight, blue / weight];
  // To a brightness the looks can work with: the brightest channel at 200 of 255.
  const high = Math.max(...mean);
  const scale = high > 0 ? 200 / high : 0;
  const [r, g, b] = mean.map((channel) => Math.round(Math.min(255, high > 0 ? channel * scale : 120)));
  return `${r} ${g} ${b}`;
}
