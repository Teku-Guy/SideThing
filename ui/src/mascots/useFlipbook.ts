import { useEffect, useState, type RefObject } from "react";
import { type MascotState } from "./engine";
import { drawAs } from "./drawAs";
import { cellOf, clipOf, nextSteps, padOf, playlist, stripSvg, type Drawing, type Gaze, type Variant } from "./flipbook";
import type { MascotId } from "./registry";

/** A strip as text, from which its pixels are drawn when it is shown. */
interface Strip {
  url: string;
  state: MascotState;
  frames: number;
  /** How long the whole clip takes. */
  ms: number;
  pad: number;
  cell: number;
}

/** A strip drawn and ready to show. */
export interface Flipbook {
  canvas: HTMLCanvasElement;
  /** Ends its movement and gives its memory back. */
  stop: () => void;
  /** Keeps its eyes to one side from now on, or lets go again. Only for a state that can (`playlist`). */
  look: (gaze: Gaze | undefined) => void;
  pad: number;
  cell: number;
}

/** Strips kept at once, shown or not. One not on show is only its text, about 100 KB. */
const KEEP = 6;

/** `?flipbook=1` uses the flipbook at the rich effects level too, `?flipbook=frame0` holds it on that frame. */
const asked = () => new URLSearchParams(location.search).get("flipbook");

/* ---------- Freeing a drawing from the page ---------- */

/** What an element takes from its parent, with the value a picture starts from. */
const PASSED_DOWN: Record<string, string> = {
  fill: "rgb(0, 0, 0)",
  "fill-opacity": "1",
  "fill-rule": "nonzero",
  stroke: "none",
  "stroke-width": "1px",
  "stroke-opacity": "1",
  "stroke-linecap": "butt",
  "stroke-linejoin": "miter",
  "stroke-dasharray": "none",
  "stroke-dashoffset": "0px",
  visibility: "visible",
};
/** What it does not. The strip sets `transform-box: fill-box` for everything, as mascots.css does. */
const ITS_OWN: Record<string, string> = { opacity: "1", "transform-box": "fill-box", "transform-origin": "0px 0px" };
const TEXT = ["font-size", "font-weight", "letter-spacing", "text-anchor"];
/** A picture cannot see the page's fonts. */
const FONT = "system-ui, sans-serif";

/** An `rgb(...)` made lighter or darker, as the brightness filter does it. Anything else is left alone. */
const brighten = (value: string, by: number) =>
  by === 1 ? value : value.replace(/^rgb\((\d+), (\d+), (\d+)\)$/, (_, ...rgb: string[]) => `rgb(${rgb.slice(0, 3).map((part) => Math.min(255, Math.round(Number(part) * by))).join(", ")})`);

const NS = / xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g;

/**
 * Draws the mascot out of sight on the stage, held still, so the look's colours reach it, and
 * writes what each element ended up looking like into classes of the strip's own.
 */
function freeDrawing(stage: HTMLElement, kind: MascotId, state: MascotState, size: number, variant?: Variant): Drawing | undefined {
  const host = document.createElement("div");
  host.dataset.still = "";
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;opacity:0";
  host.innerHTML = drawAs(kind, state, size, "s", variant);
  stage.append(host);
  try {
    const root = host.querySelector<SVGSVGElement>("svg.cn");
    if (!root) return undefined;
    const classes = new Map<string, string>();
    const nameFor = (css: string) => {
      const name = classes.get(css) ?? `s${classes.size}`;
      classes.set(css, name);
      return name;
    };
    const gone: Element[] = [];
    const todo: (() => void)[] = [];
    // First read everything, then write: a write would change what is read after it.
    const visit = (element: Element, above: Record<string, string>) => {
      const style = getComputedStyle(element);
      const drawn = element instanceof SVGGraphicsElement;
      if (element.localName === "filter" || (drawn && style.display === "none")) {
        gone.push(element);
        return;
      }
      const css: string[] = [];
      const here: Record<string, string> = {};
      if (drawn) {
        // A part made lighter or darker by a filter gets its colours made so instead.
        const lit = Number(/^brightness\(([\d.]+)\)$/.exec(style.filter)?.[1] ?? 1);
        for (const name in PASSED_DOWN) {
          const value = brighten(style.getPropertyValue(name) || PASSED_DOWN[name]!, lit);
          here[name] = value;
          if (value !== above[name]) css.push(`${name}:${value}`);
        }
        for (const name in ITS_OWN) {
          const value = style.getPropertyValue(name);
          // The outermost element's place is the strip's business.
          if (value && value !== ITS_OWN[name] && (element !== root || name === "opacity")) css.push(`${name}:${value}`);
        }
        // A turn written as an attribute stays one, but for the brows a worried face turns over.
        const turned = element.hasAttribute("transform");
        if (turned ? element.matches(".cn-worried .eyes > path") : element !== root && style.transform !== "none") css.push(`transform:${style.transform}`);
        if (element instanceof SVGTextElement) {
          css.push(`font-family:${FONT}`, ...TEXT.map((name) => `${name}:${style.getPropertyValue(name)}`));
          // Another font is another width: hold the words to the width they have on the page.
          const length = element.getComputedTextLength();
          todo.push(() => {
            element.setAttribute("textLength", length.toFixed(2));
            element.setAttribute("lengthAdjust", "spacingAndGlyphs");
          });
        }
        // The glow round lava, which stays on at the lite level. Blurring it again in every frame
        // would be slow, so a few wide faint lines under the part stand in for it, in a group of
        // their own (`.glow`), which brightens and dims with the clip.
        const glow = /^drop-shadow\((rgba?\([^)]*\)) 0px 0px ([\d.]+)px\)$/.exec(element.classList.contains("art2") ? "" : style.filter);
        if (glow) {
          const width = style.stroke === "none" ? 0 : parseFloat(style.strokeWidth), strength = parseFloat(style.opacity);
          const light = document.createElementNS("http://www.w3.org/2000/svg", "g");
          light.setAttribute("class", "glow");
          for (const [reach, share] of [[1, 0.16], [2, 0.13], [3.2, 0.1]] as const) {
            const under = `fill:none;stroke:${glow[1]};stroke-linejoin:round;stroke-linecap:round;stroke-width:${width + reach * Number(glow[2])}px;opacity:${strength * share}`;
            todo.push(() => {
              const line = element.cloneNode(true) as Element;
              line.setAttribute("class", nameFor(under));
              light.append(line);
            });
          }
          todo.push(() => element.before(light));
        }
        const r = element instanceof SVGCircleElement ? parseFloat(style.getPropertyValue("r")) : NaN;
        if (Number.isFinite(r)) todo.push(() => element.setAttribute("r", String(r)));
      } else if (element.localName === "stop") {
        css.push(`stop-color:${style.getPropertyValue("stop-color")}`, `stop-opacity:${style.getPropertyValue("stop-opacity")}`);
      }
      todo.push(() => {
        for (const name of ["style", "filter", "opacity", "font-family", ...Object.keys(PASSED_DOWN), ...TEXT]) element.removeAttribute(name);
        if (css.length) element.classList.add(nameFor(css.join(";")));
      });
      // Shapes that only cut others out have no colours to keep.
      if (element.localName !== "clipPath") for (const child of element.children) visit(child, drawn ? here : above);
    };
    visit(root, PASSED_DOWN);
    for (const write of todo) write();
    for (const element of gone) element.remove();
    const text = new XMLSerializer();
    const inside = (element: Element) => [...element.childNodes].map((node) => text.serializeToString(node)).join("").replace(NS, "");
    let defs = "";
    for (const element of root.querySelectorAll("defs")) {
      defs += inside(element);
      element.remove();
    }
    return { className: root.getAttribute("class") ?? "cn", body: inside(root).replace(/>\s+</g, "><"), defs, css: [...classes].map(([css, name]) => `.${name}{${css}}`).join("\n") };
  } finally {
    host.remove();
  }
}

/* ---------- Building strips and keeping a few ---------- */

interface Kept {
  strip: Promise<Strip | undefined>;
  url?: string;
  /** How many mascots are showing it, or waiting for it. */
  users: number;
}
const kept = new Map<string, Kept>();

/** Waits for a quiet moment, so building never holds up a press or a turn. */
const quiet = () => new Promise<void>((done) => ("requestIdleCallback" in window ? requestIdleCallback(() => done(), { timeout: 1000 }) : setTimeout(done, 60)));

async function build(entry: Kept, key: string, stage: HTMLElement, kind: MascotId, state: MascotState, size: number, variant?: Variant): Promise<Strip | undefined> {
  await document.fonts.ready;
  await quiet();
  // The mascot changed its mood again before this one was started.
  if (entry.users === 0) {
    if (kept.get(key) === entry) kept.delete(key);
    return undefined;
  }
  const start = performance.now();
  const drawing = freeDrawing(stage, kind, state, size, variant);
  if (!drawing) return undefined;
  const clip = clipOf(state, variant);
  const svg = stripSvg(drawing, clip, size);
  entry.url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const written = performance.now();
  if (asked()) performance.measure(`flipbook ${kind} ${state} ${size}`, { start, end: written, detail: { chars: svg.length } });
  return { url: entry.url, state, frames: clip.frames, ms: (clip.frames / clip.fps) * 1000, pad: padOf(size), cell: cellOf(size) };
}

/** Takes a strip from those kept, or starts one. Undefined when `KEEP` are all on show already. */
function take(key: string, stage: HTMLElement, kind: MascotId, state: MascotState, size: number, variant?: Variant): Kept | undefined {
  let entry = kept.get(key);
  if (!entry) {
    for (const [old, { users, url }] of kept) {
      if (kept.size < KEEP) break;
      if (users > 0) continue;
      if (url) URL.revokeObjectURL(url);
      kept.delete(old);
    }
    if (kept.size >= KEEP) return undefined;
    const made: Kept = { users: 0, strip: Promise.resolve(undefined) };
    made.strip = build(made, key, stage, kind, state, size, variant).catch(() => undefined);
    entry = made;
  }
  entry.users += 1;
  // The last one taken goes to the end, so the first is the one longest unused.
  kept.delete(key);
  kept.set(key, entry);
  return entry;
}

/** How much of a playlist is handed to the browser at a time. */
const STRETCH_MS = 20_000;

/**
 * Plays a strip in the order of its playlist, a stretch at a time, as steps of a transform: the
 * browser moves it by itself and this runs again only when the stretch is over. `play` drops what
 * is left of the stretch for another playlist.
 */
function perform(canvas: HTMLCanvasElement, list: NonNullable<ReturnType<typeof playlist>>, cell: number): { end: () => void; play: (list: NonNullable<ReturnType<typeof playlist>>) => void } {
  let now: Animation | undefined;
  const next = () => {
    const steps = nextSteps(list, STRETCH_MS);
    const total = steps.reduce((sum, { ms }) => sum + ms, 0);
    const place = (frame: number) => `translateX(${-frame * cell}px)`;
    let at = 0;
    const keys: Keyframe[] = steps.map(({ frame, ms }) => {
      const key = { offset: at / total, transform: place(frame), easing: "steps(1, end)" };
      at += ms;
      return key;
    });
    const last = steps[steps.length - 1];
    if (!last) return;
    keys.push({ offset: 1, transform: place(last.frame) });
    const before = now;
    now = canvas.animate(keys, { duration: total, fill: "forwards" });
    before?.cancel();
    now.onfinish = next;
  };
  next();
  return {
    end: () => {
      if (now) now.onfinish = null;
      now?.cancel();
    },
    play: (other) => {
      if (now) now.onfinish = null;
      list = other;
      next();
    },
  };
}

/**
 * Draws a strip's pixels, once. It is shown as this canvas and not as an <img> of the SVG,
 * because a browser without a graphics chip draws an SVG image again each time it slides.
 */
async function paint(strip: Strip): Promise<Omit<Flipbook, "pad" | "cell"> | undefined> {
  const image = new Image();
  image.src = strip.url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = strip.cell * strip.frames;
  canvas.height = strip.cell;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.drawImage(image, 0, 0);
  const held = asked()?.match(/^frame(\d+)$/)?.[1];
  const list = held === undefined ? playlist(strip.state, Math.random) : null;
  let show: ReturnType<typeof perform> | undefined;
  if (list) {
    canvas.style.animation = "none";
    show = perform(canvas, list, strip.cell);
  } else if (held === undefined) {
    canvas.style.animationDuration = `${strip.ms}ms`;
    canvas.style.animationTimingFunction = `steps(${strip.frames})`;
  } else {
    canvas.style.animation = "none";
    canvas.style.transform = `translateX(${-(Number(held) % strip.frames) * strip.cell}px)`;
  }
  const stop = () => {
    show?.end();
    // Gives its memory back now, not when the browser next tidies up.
    canvas.width = 0;
  };
  let looking: Gaze | undefined;
  const look = (gaze: Gaze | undefined) => {
    if (gaze === looking || !show || strip.state !== "idle") return;
    looking = gaze;
    const other = playlist(strip.state, Math.random, gaze);
    if (other) show.play(other);
  };
  return { canvas, stop, look };
}

/* ---------- The hook ---------- */

/**
 * What the strip's colours depend on, or null where there is to be no flipbook: a frozen page,
 * the rich effects level, or someone who has asked for less motion.
 */
function sceneOf(stage: HTMLElement): string | null {
  const { look, mode, fx, frozen } = stage.dataset;
  if (frozen !== undefined || (fx !== "lite" && !asked())) return null;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  // Some looks change their accent from screen to screen.
  const style = getComputedStyle(stage);
  return [look, mode, fx, ...["acc", "ink", "fg", "bk", "bad", "warn"].map((name) => style.getPropertyValue(`--st-${name}`).trim())].join("|");
}

/**
 * The flipbook to show for a mascot, once it is ready, or undefined to show the drawing itself.
 * It is built after the first draw and in a quiet moment, and again when the look changes.
 * `next` is a state it is about to change to, whose strip is made ready (as text, not pixels).
 * `gaze` is the side something worth watching is on.
 */
export function useFlipbook(host: RefObject<HTMLElement | null>, kind: MascotId, state: MascotState, size: number, still: boolean, variant?: Variant, next?: { state: MascotState; variant?: Variant }, gaze?: Gaze): Flipbook | undefined {
  const [scene, setScene] = useState<string | null>(null);
  const [shown, setShown] = useState<{ key: string; book: Flipbook }>();
  const keyOf = (state: MascotState, variant?: Variant) => (scene === null || still ? null : [kind, state, variant ?? "", size, scene].join("|"));
  const key = keyOf(state, variant);
  const nextState = next?.state, nextVariant = next?.variant;
  const nextKey = nextState ? keyOf(nextState, nextVariant) : null;

  useEffect(() => {
    const stage = host.current?.closest<HTMLElement>("[data-stage]");
    if (still || !stage) return;
    const look = () => setScene(sceneOf(stage));
    look();
    const watch = new MutationObserver(look);
    watch.observe(stage, { attributes: true, attributeFilter: ["data-look", "data-mode", "data-fx", "data-screen", "data-frozen"] });
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    calm.addEventListener("change", look);
    return () => {
      watch.disconnect();
      calm.removeEventListener("change", look);
    };
  }, [host, still]);

  useEffect(() => {
    const stage = host.current?.closest<HTMLElement>("[data-stage]");
    if (key === null || !stage) return;
    const entry = take(key, stage, kind, state, size, variant);
    if (!entry) return;
    let left = false;
    let painted: Awaited<ReturnType<typeof paint>>;
    void entry.strip
      .then(async (strip) => {
        if (left || !strip) return;
        painted = await paint(strip);
        if (!painted) return;
        if (left) painted.stop();
        else setShown({ key, book: { ...painted, pad: strip.pad, cell: strip.cell } });
      })
      .catch(() => {
        // A strip that will not load leaves the drawing in place, moving as one piece.
      });
    return () => {
      left = true;
      entry.users -= 1;
      painted?.stop();
      setShown(undefined);
    };
  }, [host, key, kind, state, size, variant]);

  // After the effect above, so the strip on show is counted as in use before this asks for one.
  useEffect(() => {
    const stage = host.current?.closest<HTMLElement>("[data-stage]");
    if (nextKey === null || !nextState || !stage) return;
    const entry = take(nextKey, stage, kind, nextState, size, nextVariant);
    return () => {
      if (entry) entry.users -= 1;
    };
  }, [host, nextKey, kind, nextState, size, nextVariant]);

  const book = shown && shown.key === key ? shown.book : undefined;
  useEffect(() => book?.look(gaze), [book, gaze]);
  return book;
}
