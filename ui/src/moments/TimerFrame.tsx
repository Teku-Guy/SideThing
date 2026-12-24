import { elapsedShare } from "../data/pomodoro";
import type { Pomodoro } from "../data/types";

/**
 * While a block is running and another screen is up, the edge of the screen shows how far the
 * block has got. This is the plain first version: a bar along the top. Ticket 041 makes it the
 * prototype's frame around the whole screen.
 */
export function TimerFrame({ pomodoro }: { pomodoro: Pomodoro }) {
  const block = pomodoro.blocks[pomodoro.current];
  const share = elapsedShare((block?.minutes ?? 0) * 60, pomodoro.leftSec);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10">
      <div className="absolute top-0 left-0 h-1 origin-left bg-acc" style={{ width: "100%", transform: `scaleX(${share})` }} />
    </div>
  );
}
