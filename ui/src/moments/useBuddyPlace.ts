import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { STAGE_H, STAGE_W } from "../components/Stage";
import { placeOf, roomToWalk, shiftOf, spotFor, UNDER_TABS, type Rect } from "../mascots/spot";

export interface BuddyPlace {
  x: number;
  y: number;
  /** The screen wants no bubble here (`data-buddy-quiet` on the spot). */
  quiet?: boolean;
}

/** A buddy whose spot goes away, such as the tile that is run again, stays this long, to be seen reacting. */
const STAY_MS = 3000;

/** The element the screen marked for the buddy, if it is drawn at all. */
const markedSpot = (stage: HTMLElement) =>
  [...stage.querySelectorAll<HTMLElement>("main [data-buddy-spot]")].find((element) => element.getClientRects().length > 0);

/** How stage pixels come from the browser's, which a scaled stage is measured in. Null while it has no size. */
function stagePixels(stage: HTMLElement): ((rect: DOMRect) => Rect) | null {
  const from = stage.getBoundingClientRect();
  const scale = from.width / STAGE_W;
  if (!(scale > 0)) return null;
  return (rect) => ({ x: (rect.left - from.left) / scale, y: (rect.top - from.top) / scale, width: rect.width / scale, height: rect.height / scale });
}

/** The boxes of these elements, in stage pixels. */
export function boxesOf(stage: HTMLElement, selector: string): Rect[] {
  const toStage = stagePixels(stage);
  return toStage ? [...stage.querySelectorAll(selector)].map((element) => toStage(element.getBoundingClientRect())) : [];
}

/** Every row of every word on the stage but the buddy's own, in stage pixels. Slow: only for now and then. */
export function wordsOn(stage: HTMLElement): Rect[] {
  const toStage = stagePixels(stage);
  if (!toStage) return [];
  const found: Rect[] = [];
  const words = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (words.nextNode()) {
    const word = words.currentNode;
    if (!word.textContent?.trim() || word.parentElement?.closest("[data-buddy], style")) continue;
    range.selectNodeContents(word);
    for (const rect of range.getClientRects()) found.push(toStage(rect));
  }
  return found.filter(isDrawn);
}
const isDrawn = ({ width, height }: Rect) => width > 0 && height > 0;

/**
 * How many pixels the buddy, at `from`, can walk `way` before it would cover a word, a picture or
 * something that can be pressed. It looks at every word on the screen, so it is only for asking now
 * and then: just before a walk.
 */
export function measureWalk(from: BuddyPlace, size: number, way: "left" | "right", want: number): number {
  const stage = document.querySelector<HTMLElement>("[data-stage]");
  const toStage = stage && stagePixels(stage);
  if (!toStage) return 0;
  const things = [...boxesOf(stage, "button:not([data-buddy] *), a, img, input").filter(isDrawn), ...wordsOn(stage)];
  const spot = markedSpot(stage);
  const ledge = spot && placeOf(spot.dataset.buddyAt) === "above" ? toStage(spot.getBoundingClientRect()) : undefined;
  return roomToWalk({ from, size, way, want, things, ledge });
}

/** Measures where the buddy belongs now, in stage pixels. Null where a look takes it off the screen. */
function measure(stage: HTMLElement, spot: HTMLElement | undefined, size: number): BuddyPlace | null {
  if (spot) {
    const toStage = stagePixels(stage);
    if (!toStage) return null;
    const { x, y } = spotFor({
      stage: { width: STAGE_W, height: STAGE_H },
      element: toStage(spot.getBoundingClientRect()),
      at: placeOf(spot.dataset.buddyAt),
      shift: shiftOf(spot.dataset.buddyShift),
      size,
    });
    // Never on the tabs, which take the taps there: its feet then come down in front of the spot.
    return { x, y: Math.max(UNDER_TABS, y), quiet: spot.dataset.buddyQuiet !== undefined };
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
 *
 * When the marked element goes away and the screen stays, the buddy keeps its place for three
 * seconds: on the Deck that is a tile being run again, and the buddy is about to react to it. `stay`
 * keeps it there for as long as it is true, whatever the screen does.
 */
export function useBuddyPlace(size: number, stay = false): BuddyPlace | null {
  const [place, setPlace] = useState<BuddyPlace | null>(null);
  /** The screen that marked the last spot, and since when it has marked none. */
  const marked = useRef<{ on: string; goneAt?: number } | null>(null);
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const staying = useRef(stay);
  staying.current = stay;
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
    clearTimeout(later.current);
    if (staying.current && marked.current) return;
    const on = `${stage.dataset.look} ${stage.dataset.screen}`;
    if (spot) marked.current = { on };
    else if (marked.current?.on === on) {
      const goneAt = (marked.current.goneAt ??= Date.now());
      const left = goneAt + STAY_MS - Date.now();
      if (left > 0) {
        later.current = setTimeout(update, left);
        return;
      }
    }
    const next = measure(stage, spot, size);
    setPlace((now) => (now && next && Math.abs(now.x - next.x) < 1 && Math.abs(now.y - next.y) < 1 && Boolean(now.quiet) === Boolean(next.quiet) ? now : next));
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
      clearTimeout(later.current);
      observer.disconnect();
      watch.current = null;
      watched.current = undefined;
      stage.removeEventListener("animationend", update);
      stage.removeEventListener("transitionend", update);
    };
  }, [update]);

  return place;
}
