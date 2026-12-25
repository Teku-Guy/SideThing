import { Icon } from "../components/Icon";
import { awayLine } from "../components/lines";
import { clockTime, dateLine, type WallClock } from "../data/clock";
import { bigTime, primaryLabel, statusLine, timerCaption } from "../data/pomodoro";
import type { LinkReason, LinkState, PomodoroTimer } from "../data/types";
import { lastSeen, linkHelp } from "../data/words";

/**
 * What the screen shows while the PC cannot be used: the date and time, the timer
 * (the device runs that itself), and how the link stands, with a quieter line saying what to do or
 * what comes back. It says that the PC is off only when that is known (`link`; left out, it is). With
 * `staleSec` it also says when the PC was last heard, at the end of the date's line.
 * A look can take the panel away or draw its own: `--st-panel` is its fill and `--st-panel-line`
 * its border, and `data-panel` marks it. `now` is the time of day (`useNow`). With none known there is
 * no date and no clock, and the timer takes the clock's place, large, with its caption where the date was.
 * Token classes only, so every look and both modes draw it right.
 */
export function PcOff({
  pc,
  pomodoro,
  link = "off",
  linkReason,
  staleSec,
  now,
}: {
  pc: string;
  pomodoro: PomodoroTimer;
  link?: LinkState;
  linkReason?: LinkReason;
  staleSec?: number;
  now?: WallClock;
}) {
  const [time = "", half = ""] = clockTime(now).split(" ");
  const left = bigTime(pomodoro.leftSec);
  const help = linkHelp(link, linkReason);
  const caption = (
    <>
      {timerCaption(pomodoro)}
      {pomodoro.state === "paused" && `, ${statusLine(pomodoro).toLowerCase()}`}
    </>
  );
  return (
    // One quiet panel holds it all: some looks paint a bright picture behind the words.
    <div data-panel="pc-off" className="absolute inset-y-4 right-[var(--st-gutter,32px)] left-[var(--st-gutter,32px)] flex flex-col justify-center rounded-look border border-[color:var(--st-panel-line,var(--st-line))] bg-[color:var(--st-panel,var(--st-surf))] px-9">
      <div className="flex justify-between gap-6 text-[16px] font-bold text-sub">
        <span className="flex min-w-0 items-center gap-3 uppercase tracking-[1.6px]">
          {time ? (
            <span data-date>{dateLine(now)}</span>
          ) : (
            <>
              <span className={`size-3 shrink-0 rounded-full ${pomodoro.state === "running" ? "bg-acc" : "border-2 border-sub"}`} aria-hidden="true" />
              <span className="truncate">{caption}</span>
            </>
          )}
        </span>
        <span className="shrink-0 font-medium">{lastSeen(staleSec)}</span>
      </div>
      {time ? (
        <div data-clock className="-ml-[5px] text-[150px] leading-[1.02] font-display tracking-[-6px] tabular-nums">
          {time}
          <span className="ml-3 text-[34px] tracking-normal text-sub">{half}</span>
        </div>
      ) : (
        <div className="-ml-[5px] text-[150px] leading-[1.02] font-display tracking-[-6px] tabular-nums">
          {left.text}
          {left.unit && <span className="ml-3 text-[34px] tracking-normal text-sub">{left.unit}</span>}
        </div>
      )}
      <div className="mt-4 flex items-center gap-7 border-t border-line pt-5">
        {time && (
          <div className="flex max-w-[45%] min-w-0 shrink-0 items-center gap-[14px] border-r border-line pr-7">
            <span className={`size-3 shrink-0 rounded-full ${pomodoro.state === "running" ? "bg-acc" : "border-2 border-sub"}`} aria-hidden="true" />
            <span className="min-w-0 leading-[normal]">
              <b className="block text-[24px] tabular-nums">{left.text}{left.unit && <span className="ml-1 text-[18px]">{left.unit}</span>}</b>
              <span className="block truncate text-[16px] font-medium text-sub">{caption}</span>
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
      <div className="mt-5 text-[16px] font-medium text-sub">{`Press the dial to ${primaryLabel(pomodoro).toLowerCase()} the timer`}</div>
    </div>
  );
}
