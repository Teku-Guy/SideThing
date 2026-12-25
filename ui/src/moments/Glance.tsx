import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { bigTime, spentShare, timerCaption, turnedWords } from "../data/pomodoro";
import { hasTrack } from "../data/media";
import { textOf } from "../data/odd";
import type { Media, PomodoroTimer } from "../data/types";
import { clockTime } from "../data/clock";

/**
 * The always-on display: what matters at a glance, dim, on black, after the screen has been
 * left alone for a while. `away` is why the PC cannot be used (`awayLine()`), on a quiet line of its
 * own. It is always black with white words at low strength, so a lit pixel is
 * rare and it reads the same on every look and in both modes. Only the bar takes the look's
 * accent, and always the dark one: a light mode's accent is too deep for black. `clock` fixes the time shown, for screenshots. With
 * Buddies on, the dimmed BuddyHome takes its place.
 */
export function Glance({ media, pomodoro, clock, away }: { media: Media; pomodoro: PomodoroTimer; clock?: string; away?: string }) {
  const [now, setNow] = useState(() => clockTime(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setNow(clockTime(new Date())), 10_000);
    return () => clearInterval(timer);
  }, []);
  // The look's dark colours belong to an element that names the look and is not in light mode, so
  // this one repeats the name it finds on the stage.
  const root = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState<string>();
  useLayoutEffect(() => setLook(root.current?.parentElement?.closest<HTMLElement>("[data-look]")?.dataset.look), []);
  const time = clock ?? now;
  // With a phase running the timer is the big figure; otherwise the clock is.
  const timing = pomodoro.state === "running";
  // A phase that has just begun: its caption says so, brighter, and the bar beats a few times (styles/motion.css).
  const turned = turnedWords(pomodoro);
  const left = bigTime(pomodoro.leftSec);
  return (
    <div data-moment ref={root} data-look={look} data-mode="dark" role="status" aria-label="Always-on display" className="absolute inset-0 z-40 bg-black text-white">
      {timing && <div className="absolute top-7 right-9 text-[18px] font-semibold tabular-nums text-white/55">{time}</div>}
      <div className="absolute top-1/2 left-10 max-w-[720px] -translate-y-[54%] leading-[normal]">
        {timing && <div className={`text-[18px] font-bold tracking-[1.6px] uppercase ${turned ? "text-white/90" : "text-white/55"}`}>{turned?.line ?? timerCaption(pomodoro)}</div>}
        <div className="text-[176px] leading-[1.02] font-light tracking-[-7px] tabular-nums text-white/62">
          {timing ? left.text : time}
          {timing && left.unit && <span className="ml-4 text-[64px] tracking-normal">{left.unit}</span>}
        </div>
        {hasTrack(media) && (
          <div className="truncate text-[20px] font-medium text-white/55">{[media.title, media.artist].map(textOf).filter(Boolean).join(" · ")}</div>
        )}
        {away && <div className="truncate text-[20px] font-medium text-white/55">{away}</div>}
      </div>
      {timing && (
        <div data-turned={turned ? "" : undefined} className={`absolute right-10 bottom-[30px] left-10 h-1 rounded-full ${turned ? "bg-white/40" : "bg-white/10"}`}>
          <div className={`absolute inset-y-0 left-0 bg-acc/70 ${pomodoro.phase === "break" ? "break-dashes" : "rounded-full"}`} style={{ width: `${spentShare(pomodoro) * 100}%` }} />
        </div>
      )}
    </div>
  );
}
