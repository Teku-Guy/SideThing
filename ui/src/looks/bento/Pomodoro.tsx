import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { PlayingBars } from "../../components/PlayingBars";
import { ProgressBar } from "../../components/ProgressBar";
import type { PomodoroBlock } from "../../data/types";
import { elapsedShare, sessionLength, timeLeft } from "../../data/pomodoro";
import type { ScreenProps } from "../registry";

/** What a block is called on a card line: "Work", "Break". */
function blockName(block: PomodoroBlock): string {
  return block.kind === "work" ? "Work" : "Break";
}

/** A block's length as the card writes it: "50 min". One block summed by the session helper is it. */
function blockLength(block: PomodoroBlock): string {
  return sessionLength([block]);
}

/** Every Bento card: its fill, hairline edge, corners, lift, and the clip the slice gives it. */
const CARD = "min-w-0 overflow-hidden rounded-look border border-fg/6 bg-card shadow-card";

/** As many 56 px rows as the blocks card has room for. A longer list is cut, not squeezed. */
const MAX_BLOCKS = 5;

/**
 * Bento's Pomodoro screen: a tray of cards. The running block with its time and progress, the
 * session's blocks, the timer's controls, what is playing, and the first GPU.
 */
export function Pomodoro({ pomodoro, media, stats, actions, focus }: ScreenProps) {
  const blocks = pomodoro.blocks;
  // An index that is missing, odd or past the end falls back to the first block.
  const asked = Number.isInteger(pomodoro.current) ? pomodoro.current : 0;
  const current = Math.max(0, Math.min(asked, blocks.length - 1));
  const running = blocks[current];
  const spent = elapsedShare((running?.minutes ?? 0) * 60, pomodoro.leftSec);
  const left = timeLeft(pomodoro.leftSec);
  // The time sits right on top of the bar, so the buddy walks just below it, on the edge of the
  // bottom row of cards. That row is 752 px wide; the bar starts 25 px in and is 456 px long.
  const walked = (25 + spent * 456) / 752;
  const header = running ? `${blockName(running)} · ${current + 1} of ${blocks.length}` : "No session";
  // No end time known (the stand-in has none after a skip): show nothing, not a bare "Ends".
  const ends = pomodoro.endsAt.trim() ? `Ends ${pomodoro.endsAt.trim()}` : "";
  const gpu = stats.gpus[0];
  const load = gpu && Number.isFinite(gpu.load) ? Math.round(gpu.load) : 0;

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-2.5 px-6 pt-2.5 pb-3.5">
      <div className="grid min-h-0 grid-cols-[1fr_236px] gap-2.5">
        {/* The block that is running. */}
        <div className={`${CARD} px-6 py-[18px]`}>
          <div className="flex justify-between gap-3">
            <span className="min-w-0 truncate leading-[normal] text-[14px] font-bold tracking-[1.2px] text-acc uppercase">
              {header}
            </span>
            <span className="whitespace-nowrap leading-[normal] text-[14px] font-bold tracking-[1.2px] text-sub uppercase">
              {ends}
            </span>
          </div>
          <div
            role="timer"
            aria-label={`Time left ${left}`}
            className="-ml-[6px] text-[152px] leading-[1.12] font-extrabold tracking-[-6.5px] tabular-nums"
          >
            {left}
          </div>
          <ProgressBar value={spent} label="Block progress" fill="acc" className="mt-3.5" />
        </div>
        {/* The session, block by block. */}
        <div className={`${CARD} px-4 py-2.5`}>
          <ul>
            {blocks.slice(0, MAX_BLOCKS).map((block, index) => (
              <li
                key={`${block.kind}-${index}`}
                aria-current={index === current ? "step" : undefined}
                className={`flex h-14 items-center justify-between gap-3 text-[16px] ${
                  index === current ? "font-bold" : "border-t border-fg/6 font-medium text-sub"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <i
                    aria-hidden="true"
                    className={`size-2 flex-none rounded-full ${index === current ? "bg-acc" : "bg-idle"}`}
                  />
                  <span className="min-w-0 truncate">{blockName(block)}</span>
                </span>
                <span className="whitespace-nowrap tabular-nums">{blockLength(block)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div
        className="grid min-h-0 grid-cols-[1.2fr_1.5fr_1fr] gap-2.5"
        data-buddy-spot
        data-buddy-at="above"
        data-buddy-shift={walked}
      >
        {/* The timer's controls. */}
        <div className={`${CARD} px-3.5`}>
          <div className="flex h-full items-center gap-[22px] px-2.5 text-[26px]">
            <button
              type="button"
              aria-label={pomodoro.running ? "Pause the block" : "Resume the block"}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className="grid size-16 flex-none place-items-center rounded-full bg-acc text-ink outline-offset-3 outline-acc data-focus:outline-3"
            >
              <Icon name={pomodoro.running ? "pause" : "play"} />
            </button>
            <button
              type="button"
              aria-label="Skip to the next block"
              onClick={() => actions.skipBlock()}
              data-focus={focus?.index === 1 || undefined}
              className="-m-4 box-content grid size-[26px] flex-none place-items-center p-4 rounded-full -outline-offset-6 outline-acc data-focus:outline-3"
            >
              <Icon name="skip" />
            </button>
            <button
              type="button"
              aria-label="Restart the block"
              onClick={() => actions.resetBlock()}
              data-focus={focus?.index === 2 || undefined}
              className="-m-4 box-content grid size-[26px] flex-none place-items-center p-4 rounded-full -outline-offset-6 outline-acc data-focus:outline-3"
            >
              <Icon name="reset" />
            </button>
          </div>
        </div>
        {/* A little of Now playing. */}
        <div className={`${CARD} flex items-center gap-3 p-3 pr-4`}>
          <CoverArt className="size-12 flex-none rounded-[10px]" />
          <span className="min-w-0 flex-1 leading-[1.3]">
            <b className="block truncate text-[15px] font-bold">{media.title}</b>
            <span className="block truncate text-[14px] text-sub">{media.artist}</span>
          </span>
          <PlayingBars fill="ok" className="flex-none" />
        </div>
        {/* A little of Stats: the first GPU, when the machine has one. */}
        {gpu && (
          <div className={`${CARD} px-4 py-3`}>
            <div className="truncate leading-[normal] text-[14px] font-bold tracking-[1.2px] text-sub uppercase">
              {gpu.name}
            </div>
            <div className="mt-1 text-[26px] leading-[1.1] font-extrabold tracking-[-1px] tabular-nums">
              {`${load}%`}
            </div>
            <ProgressBar value={load / 100} label={`${gpu.name} load`} fill="warn" className="mt-2" />
          </div>
        )}
      </div>
    </div>
  );
}
