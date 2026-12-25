import { useLayoutEffect, useRef, useState } from "react";
import { bigTime, inSession, spentShare, statusLine, timerCaption, turnedWords } from "../data/pomodoro";
import { hasTrack } from "../data/media";
import { textOf } from "../data/odd";
import type { Media, PomodoroTimer } from "../data/types";
import { clockTime, dateLine, type WallClock } from "../data/clock";

/**
 * The always-on display: what matters at a glance, dim, on black, after the screen has been
 * left alone for a while. `away` is why the PC cannot be used (`awayLine()`), on a quiet line of its
 * own. It is always black with white words at low strength, so a lit pixel is
 * rare and it reads the same on every look and in both modes. Only the bar takes the look's
 * accent, and always the dark one: a light mode's accent is too deep for black. With
 * Buddies on, the dimmed BuddyHome takes its place.
 *
 * `now` is the time of day (`useNow`). With none known no clock is drawn, and the big figure goes to
 * what there is: the timer when a session stands paused, or else the track's title, or else why the
 * PC is away, set large. With none of them the display is black.
 */
export function Glance({ media, pomodoro, now, away }: { media: Media; pomodoro: PomodoroTimer; now?: WallClock; away?: string }) {
  // The look's dark colours belong to an element that names the look and is not in light mode, so
  // this one repeats the name it finds on the stage.
  const root = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState<string>();
  useLayoutEffect(() => setLook(root.current?.parentElement?.closest<HTMLElement>("[data-look]")?.dataset.look), []);
  const time = clockTime(now);
  // The date goes with the clock: above it when the clock is the big figure, beside it when the timer is.
  const date = time ? dateLine(now) : "";
  // With a phase running the timer is the big figure; otherwise the clock is. With no clock, a paused session's timer is.
  const running = pomodoro.state === "running";
  const timing = running || (!time && inSession(pomodoro));
  const track = hasTrack(media);
  const words = [media.title, media.artist].map(textOf).filter(Boolean);
  // The big figure: the timer, or else the clock. With neither, there is none.
  const figure = timing || time !== "";
  // A phase that has just begun: its caption says so, brighter, and the bar beats a few times (styles/motion.css).
  const turned = turnedWords(pomodoro);
  const left = bigTime(pomodoro.leftSec);
  return (
    <div data-moment ref={root} data-look={look} data-mode="dark" role="status" aria-label="Always-on display" className="absolute inset-0 z-40 bg-black text-white">
      {timing && time && (
        <div className="absolute top-7 right-9 text-[18px] font-semibold tabular-nums text-white/55">
          {date && <span data-date>{date} · </span>}
          <span data-clock>{time}</span>
        </div>
      )}
      <div className="absolute top-1/2 left-10 max-w-[720px] -translate-y-[54%] leading-[normal]">
        {timing && (
          <div className={`text-[18px] font-bold tracking-[1.6px] uppercase ${turned ? "text-white/90" : "text-white/55"}`}>
            {turned?.line ?? timerCaption(pomodoro)}
            {!running && `, ${statusLine(pomodoro).toLowerCase()}`}
          </div>
        )}
        {!timing && date && <div data-date className="text-[18px] font-bold tracking-[1.6px] uppercase text-white/55">{date}</div>}
        {figure && (
          <div data-clock={timing ? undefined : ""} className="text-[176px] leading-[1.02] font-light tracking-[-7px] tabular-nums text-white/62">
            {timing ? left.text : time}
            {timing && left.unit && <span className="ml-4 text-[64px] tracking-normal">{left.unit}</span>}
          </div>
        )}
        {figure ? (
          <>
            {track && <div className="truncate text-[20px] font-medium text-white/55">{words.join(" · ")}</div>}
            {away && <div className="truncate text-[20px] font-medium text-white/55">{away}</div>}
          </>
        ) : (
          // No clock and no timer: what there is to say is the big line, the track before why the PC is away.
          <>
            {(track || away) && <div className="line-clamp-2 pb-2 text-[60px] leading-[1.1] font-light tracking-[-2px] break-words text-white/62">{track ? words[0] : away}</div>}
            {track && words[1] && <div className="truncate text-[20px] font-medium text-white/55">{words[1]}</div>}
            {track && away && <div className="truncate text-[20px] font-medium text-white/55">{away}</div>}
          </>
        )}
      </div>
      {running && (
        <div data-turned={turned ? "" : undefined} className={`absolute right-10 bottom-[30px] left-10 h-1 rounded-full ${turned ? "bg-white/40" : "bg-white/10"}`}>
          <div className={`absolute inset-y-0 left-0 bg-acc/70 ${pomodoro.phase === "break" ? "break-dashes" : "rounded-full"}`} style={{ width: `${spentShare(pomodoro) * 100}%` }} />
        </div>
      )}
    </div>
  );
}
