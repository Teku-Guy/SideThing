import { useEffect, useState } from "react";
import { timeLeft } from "../data/pomodoro";
import type { Pomodoro } from "../data/types";
import { clockTime, dateLine } from "./idle";

/**
 * What the screen shows while the PC is off: the date and time, the timer if a block is set up
 * (the device runs that itself), and a line saying what comes back when the PC wakes.
 * `at` fixes the moment shown, for screenshots.
 * This is the plain first version. Ticket 045 gives it the prototype's look.
 */
export function PcOff({ pc, pomodoro, at }: { pc: string; pomodoro: Pomodoro; at?: Date }) {
  const [now, setNow] = useState(() => at ?? new Date());
  useEffect(() => {
    if (at) return;
    const timer = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(timer);
  }, [at]);
  const [time = "", half = ""] = clockTime(now).split(" ");
  const block = pomodoro.blocks[pomodoro.current];
  return (
    <div className="absolute inset-0 flex flex-col justify-center px-10">
      <div className="text-[15px] font-bold uppercase text-sub">{dateLine(now)}</div>
      <div className="text-[96px] leading-none font-extrabold tabular-nums">
        {time}
        <span className="ml-3 text-[34px] text-sub">{half}</span>
      </div>
      <div className="mt-4 flex gap-3">
        {block && (
          <div className="rounded-look border border-line bg-surface px-5 py-3">
            <b className="block text-[20px] tabular-nums">{timeLeft(pomodoro.leftSec)}</b>
            <span className="text-[15px] text-sub">
              {block.kind === "break" ? "Break" : "Work"}, {pomodoro.current + 1} of {pomodoro.blocks.length}
            </span>
          </div>
        )}
        <div className="flex-1 rounded-look border border-line bg-surface px-5 py-3">
          <b className="block text-[17px]">{pc} is off</b>
          <span className="text-[15px] text-sub">Music, stats and the Deck return when it wakes</span>
        </div>
      </div>
    </div>
  );
}
