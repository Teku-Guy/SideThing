import { useEffect, useState } from "react";
import { elapsedShare, timeLeft } from "../data/pomodoro";
import type { Media, Pomodoro } from "../data/types";
import { clockTime } from "./idle";

/**
 * The always-on display: what matters at a glance, dim, on black, after the screen has been
 * left alone for a while. This is the one place that does not follow the look's colours: it is
 * always black with white text at low strength, so a lit pixel is rare. The look's accent is
 * used for the caption and the block bar. `clock` fixes the time shown, for screenshots. With
 * Buddies on, the dimmed BuddyHome takes its place.
 */
export function Glance({ media, pomodoro, clock }: { media: Media; pomodoro: Pomodoro; clock?: string }) {
  const [now, setNow] = useState(() => clockTime(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setNow(clockTime(new Date())), 10_000);
    return () => clearInterval(timer);
  }, []);
  const time = clock ?? now;
  const block = pomodoro.blocks[pomodoro.current];
  const passed = elapsedShare((block?.minutes ?? 0) * 60, pomodoro.leftSec);
  const share = Number.isFinite(passed) ? Math.min(1, Math.max(0, passed)) : 0;
  // With a block running the timer is the big figure; otherwise the clock is.
  const timing = pomodoro.running && block !== undefined;
  const caption = block && `${block.kind === "break" ? "Break" : "Work"} · ${pomodoro.current + 1} of ${pomodoro.blocks.length}`;
  return (
    <div role="status" aria-label="Always-on display" className="absolute inset-0 z-40 bg-black text-white">
      {timing && <div className="absolute top-7 right-9 text-[18px] font-semibold tabular-nums text-white/38">{time}</div>}
      <div className="absolute top-1/2 left-10 max-w-[720px] -translate-y-[54%] leading-[normal]">
        {timing && caption && (
          <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase opacity-75">{caption}</div>
        )}
        <div className="text-[176px] leading-[1.02] font-light tracking-[-7px] tabular-nums text-white/62">
          {timing ? timeLeft(pomodoro.leftSec) : time}
        </div>
        {media.title && (
          <div className="truncate text-[20px] font-medium text-white/40">{`${media.title} · ${media.artist}`}</div>
        )}
      </div>
      {timing && (
        <div className="absolute right-10 bottom-[30px] left-10 h-1 rounded-full bg-white/10">
          <div className="absolute inset-y-0 left-0 rounded-full bg-acc opacity-60" style={{ width: `${share * 100}%` }} />
        </div>
      )}
    </div>
  );
}
