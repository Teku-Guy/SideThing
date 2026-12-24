import { useId, useMemo, useRef, type CSSProperties } from "react";
import { drawAs } from "./drawAs";
import type { MascotState } from "./engine";
import type { Variant } from "./flipbook";
import { MASCOTS, type MascotId } from "./registry";
import { useAntics } from "./useAntics";
import { useFlipbook } from "./useFlipbook";
import { useHop } from "./useHop";
import { useSwap } from "./useSwap";

/**
 * One mascot, in one state, at a size in pixels. The drawing is SVG text from `drawAs`,
 * all of it written in this repo (nothing from outside is ever put into it), so it is set as
 * markup. `still` stops its movement, for screenshots and for the always-on display. At the lite
 * effects level a flipbook of the same drawing takes its place as soon as one is ready
 * (`useFlipbook`).
 *
 * What moves the picture as a whole, the first of these that applies: a hop, then the squash as
 * the state changes, then an antic, then the state's own movement. `hop` asks for a hop each time
 * it turns true or, as a count, changes, and `taps` each time it changes. `antics` lets it do a
 * little something of its own now and then, and `towards` is the side a walk goes to.
 * `variant="worried"` with `state="hot"` is nerves in place of heat.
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
  towards = "left",
}: {
  kind: MascotId;
  state?: MascotState;
  variant?: Variant;
  size?: number;
  still?: boolean;
  antics?: boolean;
  hop?: boolean | number;
  taps?: number;
  towards?: "left" | "right";
}) {
  // The drawing's gradient and clip ids must be unique on the page and safe inside url(#...).
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const host = useRef<HTMLSpanElement>(null);
  const { state, variant, swapping } = useSwap(host, asked, askedVariant, still);
  const markup = useMemo(() => drawAs(kind, state, size, id, variant), [kind, state, size, id, variant]);
  const { touch, name: hopping } = useHop(hop, taps);
  const antic = useAntics(kind, asked, antics && !still, touch);
  const book = useFlipbook(host, kind, state, size, still, variant, { state: asked, variant: askedVariant });
  const wrapper = {
    ref: host,
    "data-mascot": kind,
    "data-state": state,
    "data-still": still || undefined,
    "data-hop": still ? undefined : hopping,
    "data-swap": swapping || undefined,
    "data-antic": hopping || swapping ? undefined : antic,
    className: "inline-block leading-none",
    style: { width: size, height: size, "--cn-way": towards === "right" ? 1 : undefined } as CSSProperties,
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
