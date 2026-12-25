import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { awayLine } from "../components/lines";
import { clockTime } from "../data/clock";
import { bigTime, blockCaption, currentIndex, primaryLabel, statusLine } from "../data/pomodoro";
import type { LinkReason, LinkState, Pomodoro } from "../data/types";
import { lastSeen, linkHelp } from "../data/words";
import { dateLine } from "./idle";

/**
 * What the screen shows while the PC cannot be used: the date and time, the timer if a block is set
 * up (the device runs that itself), and how the link stands, with a quieter line saying what to do or
 * what comes back. It says that the PC is off only when that is known (`link`; left out, it is). With
 * `staleSec` it also says when the PC was last heard, at the end of the date's line.
 * A look can take the panel away or draw its own: `--st-panel` is its fill and `--st-panel-line`
 * its border, and `data-panel` marks it. `at` fixes the moment shown, for screenshots.
 * Token classes only, so every look and both modes draw it right.
 */
export function PcOff({
  pc,
  pomodoro,
  link = "off",
  linkReason,
  staleSec,
  at,
}: {
  pc: string;
  pomodoro: Pomodoro;
  link?: LinkState;
  linkReason?: LinkReason;
  staleSec?: number;
  at?: Date;
}) {
  const [now, setNow] = useState(() => at ?? new Date());
  useEffect(() => {
    if (at) return;
    const timer = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(timer);
  }, [at]);
  const [time = "", half = ""] = clockTime(now).split(" ");
  const left = bigTime(pomodoro.leftSec);
  const block = pomodoro.blocks[currentIndex(pomodoro)];
  const help = linkHelp(link, linkReason);
  return (
    // One quiet panel holds it all: some looks paint a bright picture behind the words.
    <div data-panel="pc-off" className="absolute inset-y-4 right-[var(--st-gutter,32px)] left-[var(--st-gutter,32px)] flex flex-col justify-center rounded-look border border-[color:var(--st-panel-line,var(--st-line))] bg-[color:var(--st-panel,var(--st-surf))] px-9">
      <div className="flex justify-between gap-6 text-[16px] font-bold text-sub">
        <span className="uppercase tracking-[1.6px]">{dateLine(now)}</span>
        <span className="font-medium">{lastSeen(staleSec)}</span>
      </div>
      <div className="-ml-[5px] text-[150px] leading-[1.02] font-display tracking-[-6px] tabular-nums">
        {time}
        <span className="ml-3 text-[34px] tracking-normal text-sub">{half}</span>
      </div>
      <div className="mt-4 flex items-center gap-7 border-t border-line pt-5">
        {block && (
          <div className="flex max-w-[45%] min-w-0 shrink-0 items-center gap-[14px] border-r border-line pr-7">
            <span className={`size-3 shrink-0 rounded-full ${pomodoro.running ? "bg-acc" : "border-2 border-sub"}`} aria-hidden="true" />
            <span className="min-w-0 leading-[normal]">
              <b className="block text-[24px] tabular-nums">{left.text}{left.unit && <span className="ml-1 text-[18px]">{left.unit}</span>}</b>
              <span className="block truncate text-[16px] font-medium text-sub">
                {blockCaption(pomodoro)}
                {!pomodoro.running && `, ${statusLine(pomodoro).toLowerCase()}`}
              </span>
            </span>
          </div>
        )}
        <div className="flex min-w-0 items-center gap-[14px]">
          <span className="grid text-[28px] text-sub">
            <Icon name="pc" />
          </span>
          <span className="min-w-0">
            <b className="line-clamp-2 text-[18px] leading-[1.25] break-words">{awayLine({ pcOn: false, link, linkReason }, pc)}</b>
            {help && <span className="mt-0.5 line-clamp-2 text-[16px] leading-[1.25] font-medium text-sub">{help}</span>}
          </span>
        </div>
      </div>
      {block && (
        <div className="mt-5 text-[16px] font-medium text-sub">{`Press the dial to ${primaryLabel(pomodoro).toLowerCase()} the timer`}</div>
      )}
    </div>
  );
}
