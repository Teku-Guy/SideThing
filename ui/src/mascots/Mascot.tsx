import { useId, useMemo, useRef } from "react";
import { drawMascot, type MascotState } from "./engine";
import { MASCOTS, type MascotId } from "./registry";
import { useAntics } from "./useAntics";
import { useFlipbook } from "./useFlipbook";

/**
 * One mascot, in one state, at a size in pixels. The drawing is SVG text from `drawMascot`,
 * all of it written in this repo (nothing from outside is ever put into it), so it is set as
 * markup. `still` stops its movement, for screenshots and for the always-on display. `antics`
 * lets it do a little something of its own now and then while it is calm. At the lite effects
 * level a flipbook of the same drawing takes its place as soon as one is ready (`useFlipbook`).
 */
export function Mascot({ kind, state = "idle", size = 300, still = false, antics = false }: { kind: MascotId; state?: MascotState; size?: number; still?: boolean; antics?: boolean }) {
  // The drawing's gradient and clip ids must be unique on the page and safe inside url(#...).
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const markup = useMemo(() => drawMascot(MASCOTS[kind], kind, state, size, id), [kind, state, size, id]);
  const antic = useAntics(state, antics && !still);
  const host = useRef<HTMLSpanElement>(null);
  const book = useFlipbook(host, kind, state, size, still);
  const wrapper = { ref: host, "data-mascot": kind, "data-state": state, "data-still": still || undefined, "data-antic": antic, className: "inline-block leading-none", style: { width: size, height: size } };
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
