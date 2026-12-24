import { useId, useMemo, useRef, type CSSProperties } from "react";
import { drawAs } from "./drawAs";
import type { MascotState } from "./engine";
import type { Gaze, Variant } from "./flipbook";
import type { Cue } from "./reactions";
import { MASCOTS, type MascotId } from "./registry";
import { useAntics } from "./useAntics";
import { useFlipbook } from "./useFlipbook";
import { useHop } from "./useHop";
import { useReact } from "./useReact";
import { useSwap } from "./useSwap";

/**
 * One mascot, in one state, at a size in pixels. The drawing is SVG text from `drawAs`,
 * all of it written in this repo (nothing from outside is ever put into it), so it is set as
 * markup. `still` stops its movement, for screenshots and for the always-on display. At the lite
 * effects level a flipbook of the same drawing takes its place as soon as one is ready
 * (`useFlipbook`).
 *
 * What moves the picture as a whole, the first of these that applies: a touch, then a reaction,
 * then the squash as the state changes, then an antic, then the state's own movement. `hop` asks
 * for a hop each time it turns true or, as a count, changes. Each change of `taps` is a stroke,
 * answered in one of three ways by turns. `react` plays a reaction once, each time its count
 * changes (`useReaction`). `antics` lets it do a little something of its own now and then,
 * `towards` is the side a walk goes to and `walkRoom` how far it can. `gaze` keeps its eyes to one
 * side while it is idle. `variant="worried"` with `state="hot"` is nerves in place of heat.
 */
export function Mascot({
  kind,
  state: asked = "idle",
  variant: askedVariant,
  size = 300,
  still = false,
  antics = false,
  hop = false,
  taps = 0,
  react,
  towards = "left",
  walkRoom,
  gaze,
}: {
  kind: MascotId;
  state?: MascotState;
  variant?: Variant;
  size?: number;
  still?: boolean;
  antics?: boolean;
  hop?: boolean | number;
  taps?: number;
  react?: Cue;
  towards?: "left" | "right";
  walkRoom?: () => number;
  gaze?: Gaze;
}) {
  // The drawing's gradient and clip ids must be unique on the page and safe inside url(#...).
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const host = useRef<HTMLSpanElement>(null);
  const { touch, name: touched } = useHop(hop, taps);
  const reaction = useReact(react, touch, touched !== undefined);
  // It first worries about the heat, and then feels it.
  const wanted = askedVariant ?? (reaction.name === "fan" && asked === "hot" && !still ? "worried" : undefined);
  const { state, variant, swapping } = useSwap(host, asked, wanted, still);
  const markup = useMemo(() => drawAs(kind, state, size, id, variant), [kind, state, size, id, variant]);
  const antic = useAntics(kind, asked, antics && !still, touch + reaction.count, walkRoom);
  // The strip to make ready: the one it is changing to, and then the one after the worry.
  const next = { state: asked, variant: state === asked && variant === wanted ? askedVariant : wanted };
  const book = useFlipbook(host, kind, state, size, still, variant, next, gaze);
  // Only ever one of these, so no two rules compete for the one animation.
  const busy = touched ? "touch" : reaction.name ? "react" : swapping ? "swap" : undefined;
  const wrapper = {
    ref: host,
    "data-mascot": kind,
    "data-state": state,
    "data-still": still || undefined,
    "data-hop": still ? undefined : touched,
    "data-react": !still && busy === "react" ? reaction.name : undefined,
    "data-swap": busy === "swap" || undefined,
    "data-antic": busy ? undefined : antic?.name,
    className: "inline-block leading-none",
    style: { width: size, height: size, "--cn-size": `${size}px`, "--cn-way": towards === "right" ? 1 : undefined, "--cn-walk": antic?.walk === undefined ? undefined : `${antic.walk}px` } as CSSProperties,
  };
  if (!book) return <span {...wrapper} dangerouslySetInnerHTML={{ __html: markup }} />;
  const { canvas, pad, cell } = book;
  return (
    <span {...wrapper} data-flipbook>
      <span
        ref={(window) => {
          // Only when it is another one: putting it in again would start the clip over.
          if (window && window.firstChild !== canvas) window.replaceChildren(canvas);
        }}
        className="flip"
        role="img"
        aria-label={`${MASCOTS[kind].name}, ${state}`}
        style={{ left: -pad, top: -pad, width: cell, height: cell }}
      />
    </span>
  );
}
