import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { blockCaption, currentIndex, statusLine, timeLeft } from "../data/pomodoro";
import type { Pomodoro } from "../data/types";
import { PC_AWAY } from "../data/words";
import { clockTime, dateLine } from "./idle";

/**
 * What the screen shows while the PC is off: the date and time, the timer if a block is set up
 * (the device runs that itself), and a line saying what comes back when the PC wakes.
 * `at` fixes the moment shown, for screenshots.
 * Token classes only, so every look and both modes draw it right.
 */
export function PcOff({ pc, pomodoro, at }: { pc: string; pomodoro: Pomodoro; at?: Date }) {
  const [now, setNow] = useState(() => at ?? new Date());
  useEffect(() => {
    if (at) return;
    const timer = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(timer);
  }, [at]);
  const [time = "", half = ""] = clockTime(now).split(" ");
  const block = pomodoro.blocks[currentIndex(pomodoro)];
  return (
    <div className="absolute inset-0 flex flex-col justify-center px-10">
      <div className="text-[15px] font-bold uppercase tracking-[1.6px] text-sub">{dateLine(now)}</div>
      <div className="-ml-[5px] text-[150px] leading-[1.02] font-display tracking-[-6px] tabular-nums">
        {time}
        <span className="ml-3 text-[34px] tracking-normal text-sub">{half}</span>
      </div>
      <div className={`mt-[18px] grid gap-3 ${block ? "grid-cols-[auto_1fr]" : "grid-cols-[1fr]"}`}>
        {block && (
          <div className="flex h-[72px] min-w-0 items-center gap-[14px] rounded-look border border-line bg-surface px-5">
            <span className={`size-[10px] shrink-0 rounded-full ${pomodoro.running ? "bg-acc" : "border-2 border-sub"}`} aria-hidden="true" />
            <span className="min-w-0 leading-[normal]">
              <b className="block text-[20px] tabular-nums">{timeLeft(pomodoro.leftSec)}</b>
              <span className="block truncate text-[15px] font-medium text-fg/68">
                {blockCaption(pomodoro)}
                {!pomodoro.running && `, ${statusLine(pomodoro).toLowerCase()}`}
              </span>
            </span>
          </div>
        )}
        <div className="flex h-[72px] min-w-0 items-center gap-[14px] rounded-look border border-line bg-surface px-5">
          <span className="grid text-[26px] text-fg/60">
            <Icon name="pc" />
          </span>
          <span className="min-w-0">
            <b className="block truncate text-[17px]">{`${pc} ${PC_AWAY}`}</b>
            <span className="block truncate text-[15px] font-medium text-fg/68">
              Music, stats and the Deck return when it wakes
            </span>
          </span>
        </div>
      </div>
      {/* No height of its own, so the clock and the cards stay where they are drawn. */}
      {block && <div className="h-0 pt-3 text-[15px] font-medium text-sub">Press the dial to start or pause the timer</div>}
    </div>
  );
}
