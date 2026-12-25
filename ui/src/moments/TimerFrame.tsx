import { spentShare } from "../data/pomodoro";
import type { PomodoroTimer } from "../data/types";

/** The line's place: 3 px wide, its outer edge 2 px in from the edge of the screen. */
const LINE = { x: 3.5, y: 3.5, width: 793, height: 473, rx: 15, fill: "none" } as const;

/** The parts of the line that fills, in its order: four straight edges, each with the corner after it. */
const EDGES = [
  { edge: "top", length: 764, axis: "X", from: -1, at: "top-[2px] inset-x-[18px] h-[3px]", bar: "left-0 h-full", corner: "top-0 right-0" },
  { edge: "right", length: 444, axis: "Y", from: -1, at: "right-[2px] inset-y-[18px] w-[3px]", bar: "top-0 w-full", corner: "right-0 bottom-0 rotate-90" },
  { edge: "bottom", length: 764, axis: "X", from: 1, at: "bottom-[2px] inset-x-[18px] h-[3px]", bar: "right-0 h-full", corner: "bottom-0 left-0 rotate-180" },
  { edge: "left", length: 444, axis: "Y", from: 1, at: "left-[2px] inset-y-[18px] w-[3px]", bar: "bottom-0 w-full", corner: "top-0 left-0 -rotate-90" },
] as const;
/** How long the bend of a corner is, in the middle of the line, between the ends of two edges. */
const CORNER = 23;
const ROUND = EDGES.reduce((sum, { length }) => sum + length + CORNER, 0);
/** The bar is this much longer than its edge at each end, so that its round ends are out of sight once the edge is full. */
const CAP = 2;

/**
 * While a phase is running and another screen is up, the edge of the screen shows how far the
 * phase has got: a thin line all the way round the screen that fills clockwise from the top-left.
 * A track in the text colour, and the part that has passed in the look's frame colour. In a break that part is dashed, so a glance tells
 * the two apart in every look. Under both
 * lies a band of the look's shade, a pixel wider on each side, so the line reads on a painted
 * background too.
 *
 * It changes every second, and the browser draws the whole box of what changed again. So the part
 * that fills is not one drawing the size of the screen: each edge is a strip 3 px wide that clips a
 * bar sliding along it, and each corner a small drawing of its own. A tick redraws one of them.
 * It lies under the small buddy, which would otherwise make it a second full-screen layer.
 */
export function TimerFrame({ pomodoro }: { pomodoro: PomodoroTimer }) {
  // Whole pixels: a move too small to see is then no change at all.
  let left = Math.round(spentShare(pomodoro) * ROUND);
  const dashes = (axis: "X" | "Y") => (pomodoro.phase === "break" ? (axis === "X" ? "break-dashes" : "break-dashes-y") : "");
  return (
    <div aria-hidden data-phase={pomodoro.phase} className="pointer-events-none absolute inset-0 z-[4]">
      <svg width="800" height="480" aria-hidden="true" className="absolute inset-0">
        <rect data-underlay {...LINE} strokeWidth={5} className="stroke-shade/55" />
        <rect {...LINE} strokeWidth={3} className="stroke-fg/14" />
      </svg>
      {EDGES.map(({ edge, length, axis, from, at, bar, corner }) => {
        const straight = Math.min(left, length);
        const bend = Math.max(0, Math.min(left - length, CORNER));
        left = Math.max(0, left - length - CORNER);
        const size = length + 2 * CAP;
        const shift = from * (straight === length ? CAP : size - straight);
        return (
          <div key={edge} className="contents">
            {straight > 0 && (
              <div className={`absolute overflow-hidden ${at} ${dashes(axis)}`}>
                <i
                  data-edge={edge}
                  className={`absolute block rounded-full bg-frame ${bar}`}
                  style={{ [axis === "X" ? "width" : "height"]: size, transform: `translate${axis}(${shift}px)` }}
                />
              </div>
            )}
            {bend > 0 && (
              <svg width="18" height="18" aria-hidden="true" className={`absolute ${corner}`}>
                <path data-corner={edge} d="M-0.5 3.5A15 15 0 0 1 14.5 18.5" fill="none" pathLength={CORNER} strokeDasharray={`${bend} ${CORNER}`} strokeWidth={3} className="stroke-frame" />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
}
