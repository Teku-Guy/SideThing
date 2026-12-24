import { useEffect, useState } from "react";
import { elapsedShare, timeLeft } from "../data/pomodoro";
import type { Media, Pomodoro } from "../data/types";
import { clockTime } from "./idle";

/**
 * The always-on display: what matters at a glance, dim, on black, after the screen has been
 * left alone for a while. `clock` fixes the time shown, for screenshots.
 * This is the plain first version. Ticket 043 gives it the prototype's look.
 */
export function Glance({ media, pomodoro, clock }: { media: Media; pomodoro: Pomodoro; clock?: string }) {
  const [now, setNow] = useState(() => clockTime(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setNow(clockTime(new Date())), 10_000);
    return () => clearInterval(timer);
  }, []);
  const time = clock ?? now;
  const block = pomodoro.blocks[pomodoro.current];
  const share = elapsedShare((block?.minutes ?? 0) * 60, pomodoro.leftSec);
  // With a block running the timer is the big figure; otherwise the clock is.
  const timing = pomodoro.running && block !== undefined;
  return (
    <div role="status" aria-label="Always-on display" className="absolute inset-0 z-40 bg-black text-white">
      {timing && <div className="absolute top-7 right-9 text-[18px] tabular-nums opacity-40">{time}</div>}
      <div className="absolute top-1/2 left-10 -translate-y-1/2">
        {timing && (
          <div className="text-[14px] font-bold uppercase text-acc opacity-75">
            {block.kind === "break" ? "Break" : "Work"} · {pomodoro.current + 1} of {pomodoro.blocks.length}
          </div>
        )}
        <div className="text-[96px] leading-none font-light tabular-nums opacity-60">{timing ? timeLeft(pomodoro.leftSec) : time}</div>
        {media.title && (
          <div className="text-[20px] opacity-40">
            {media.title} · {media.artist}
          </div>
        )}
      </div>
      {timing && <div className="absolute bottom-8 left-10 h-1 w-[720px] origin-left bg-acc opacity-60" style={{ transform: `scaleX(${share})` }} />}
    </div>
  );
}
