import { useEffect, useState } from "react";
import { coverUrl } from "../data/media";
import { coverTint } from "../data/tint";

/** The cover is looked at as this many pixels a side: enough for its colour, and nothing to hold on to. */
const SIDE = 16;

/**
 * The colour of the cover that is showing, as "r g b" for the stage's `--st-art`, or null while
 * there is no cover, it has not loaded, or its pixels cannot be read. The colour of the cover before
 * stays until the new one is known, so the screen changes once and not twice.
 */
export function useCoverTint(art: string | undefined): string | null {
  const [tint, setTint] = useState<string | null>(null);
  useEffect(() => {
    if (!art) {
      setTint(null);
      return;
    }
    let current = true;
    const image = new Image();
    // The core says anyone may read a cover, which a page from another address needs to see its pixels.
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!current) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SIDE;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return setTint(null);
        context.drawImage(image, 0, 0, SIDE, SIDE);
        setTint(coverTint(context.getImageData(0, 0, SIDE, SIDE).data));
      } catch {
        // A picture whose pixels the browser will not hand over: the look's own colours stay.
        setTint(null);
      }
    };
    image.onerror = () => current && setTint(null);
    image.src = coverUrl(art, location.search);
    return () => {
      current = false;
    };
  }, [art]);
  return tint;
}
