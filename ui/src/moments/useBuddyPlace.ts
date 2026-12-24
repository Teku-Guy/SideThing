import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { STAGE_H, STAGE_W } from "../components/Stage";
import { placeOf, shiftOf, spotFor } from "../mascots/spot";

export interface BuddyPlace {
  x: number;
  y: number;
}

/** The element the screen marked for the buddy, if it is drawn at all. */
const markedSpot = (stage: HTMLElement) =>
  [...stage.querySelectorAll<HTMLElement>("main [data-buddy-spot]")].find((element) => element.getClientRects().length > 0);

/** Measures where the buddy belongs now, in stage pixels. Null where a look takes it off the screen. */
function measure(stage: HTMLElement, spot: HTMLElement | undefined, size: number): BuddyPlace | null {
  if (spot) {
    const from = stage.getBoundingClientRect();
    const rect = spot.getBoundingClientRect();
    const scale = from.width / STAGE_W;
    if (!(scale > 0)) return null;
    return spotFor({
      stage: { width: STAGE_W, height: STAGE_H },
      element: { x: (rect.left - from.left) / scale, y: (rect.top - from.top) / scale, width: rect.width / scale, height: rect.height / scale },
      at: placeOf(spot.dataset.buddyAt),
      shift: shiftOf(spot.dataset.buddyShift),
      size,
    });
  }
  // No spot: the corner, from the variables in styles/buddy.css.
  const style = getComputedStyle(stage);
  if (style.getPropertyValue("--st-buddy-display").trim() === "none") return null;
  const gap = (name: string, normal: number) => {
    const px = parseFloat(style.getPropertyValue(name));
    return Number.isFinite(px) ? px : normal;
  };
  return { x: STAGE_W - size - gap("--st-buddy-right", 10), y: STAGE_H - size - gap("--st-buddy-bottom", 8) };
}

/**
 * Where the buddy stands: at the element the screen marked with `data-buddy-spot`, or else in
 * its corner. Measured again on every redraw, when the marked element changes size, when the
 * fonts arrive, and when something on the stage finishes moving (a screen's parts rise into
 * place, so the first measure of a new screen is a few pixels early). It redraws only when the
 * place really changed, so measuring can never set itself off again.
 */
export function useBuddyPlace(size: number): BuddyPlace | null {
  const [place, setPlace] = useState<BuddyPlace | null>(null);
  const watch = useRef<ResizeObserver | null>(null);
  const watched = useRef<HTMLElement | undefined>(undefined);

  const update = useCallback(() => {
    const stage = document.querySelector<HTMLElement>("[data-stage]");
    if (!stage) return;
    const spot = markedSpot(stage);
    if (watch.current && watched.current !== spot) {
      if (watched.current) watch.current.unobserve(watched.current);
      if (spot) watch.current.observe(spot);
      watched.current = spot;
    }
    const next = measure(stage, spot, size);
    setPlace((now) => (now && next && Math.abs(now.x - next.x) < 1 && Math.abs(now.y - next.y) < 1 ? now : next));
  }, [size]);

  // On purpose without a list of dependencies: any redraw may have moved the marked element.
  useLayoutEffect(update);

  useEffect(() => {
    const stage = document.querySelector<HTMLElement>("[data-stage]");
    if (!stage) return;
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    watch.current = observer;
    stage.addEventListener("animationend", update);
    stage.addEventListener("transitionend", update);
    void document.fonts.ready.then(update);
    update();
    return () => {
      observer.disconnect();
      watch.current = null;
      watched.current = undefined;
      stage.removeEventListener("animationend", update);
      stage.removeEventListener("transitionend", update);
    };
  }, [update]);

  return place;
}
