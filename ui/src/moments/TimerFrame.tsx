import { spentShare } from "../data/pomodoro";
import type { Pomodoro } from "../data/types";

/**
 * While a block is running and another screen is up, the edge of the screen shows how far the
 * block has got: a thin line all the way round the screen that fills clockwise from the top-left,
 * exactly like the prototype's frame. A track in the text colour at 10%, and the part that has
 * passed in the look's frame colour, drawn as one dash of a rounded rectangle whose total length is 1.
 */
export function TimerFrame({ pomodoro }: { pomodoro: Pomodoro }) {
  const share = spentShare(pomodoro);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10">
      <svg width="800" height="480" aria-hidden="true" className="absolute inset-0">
        <rect x={2.5} y={2.5} width={795} height={475} rx={16} fill="none" strokeWidth={3} className="stroke-fg/10" />
        {/* At 0 a zero-length round dash would draw a dot, so only the track shows. */}
        {share > 0 && (
          <rect
            x={2.5}
            y={2.5}
            width={795}
            height={475}
            rx={16}
            pathLength={1}
            fill="none"
            strokeDasharray={`${share} 1`}
            strokeWidth={3}
            strokeLinecap="round"
            className="stroke-frame"
          />
        )}
      </svg>
    </div>
  );
}
