import { Icon } from "../../components/Icon";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import type { PomodoroBlock } from "../../data/types";
import { fillEnd } from "../buddyWalk";
import type { ScreenProps } from "../registry";

/** Past this many blocks a segment and its name get too thin to read, so the row stops here. */
const MAX_BLOCKS = 8;

/** What a block is called in a line of text: "Work", "Break". */
function blockName(block: PomodoroBlock): string {
  return block.kind === "break" ? "Break" : "Work";
}

/** A block's length in minutes; one that is not a number reads as 0. */
function minutes(block: PomodoroBlock): number {
  return Number.isFinite(block.minutes) ? Math.max(0, Math.round(block.minutes)) : 0;
}

/** The blocks whose segment is drawn: the running one is always inside the run. */
function shownBlocks(blocks: PomodoroBlock[], current: number): { first: number; shown: PomodoroBlock[] } {
  const first =
    blocks.length <= MAX_BLOCKS
      ? 0
      : Math.max(0, Math.min(current - MAX_BLOCKS + 1, blocks.length - MAX_BLOCKS));
  return { first, shown: blocks.slice(first, first + MAX_BLOCKS) };
}

/**
 * Car Mode's Pomodoro screen: the block and what follows it, one very large time, one segment
 * per block with its name under it, and the three controls. The segment row shares its width out
 * by each block's minutes, so the names line up with the bars above them.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const blocks = pomodoro.blocks;
  // An index that is missing, odd or past the end falls back to the first block.
  const asked = Number.isInteger(pomodoro.current) ? pomodoro.current : 0;
  const current = Math.max(0, Math.min(asked, blocks.length - 1));
  const running = blocks[current];
  const spent = elapsedShare((running ? minutes(running) : 0) * 60, pomodoro.leftSec);
  // The prototype draws the colon as its own piece, so the minutes and the seconds are read
  // apart from it. One string per line, so the screen writes it as one run of text.
  const [leftMin, leftSec] = timeLeft(pomodoro.leftSec).split(":");
  const title = running ? `${blockName(running)} · ${current + 1} of ${blocks.length}` : "No block running";
  const next = blocks[current + 1];
  const nextLine = next ? `Next: ${blockName(next)}, ${minutes(next)} min` : "";
  // No end time known (the stand-in has none after a skip): show nothing, not a bare "Ends".
  const endsLine = pomodoro.endsAt.trim() ? `Ends ${pomodoro.endsAt.trim()}` : "";
  const { first, shown } = shownBlocks(blocks, current);
  // Each segment and its name take the same share of the row, worked out from the data.
  const grow = (block: PomodoroBlock) => ({ flex: `${Math.max(1, minutes(block))} 1 0%` });

  // The big time stands right on the bars, so the buddy walks over the line above the time, level
  // with the end of the fill. That line and the bars are both 728 px wide.
  const walked = fillEnd({ lengths: shown.map((block) => Math.max(1, minutes(block))), current: current - first, spent, width: 728, gap: 6 }) / 728;

  return (
    <div className="flex h-full flex-col px-9 pt-3.5">
      <div className="flex-1" />
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={walked} className="flex items-baseline justify-between">
        <span className="min-w-0 truncate text-[15px] font-bold tracking-[2px] text-acc uppercase">
          {title}
        </span>
        <span className="ml-4 min-w-0 truncate text-[15px] font-medium text-sub">{nextLine}</span>
      </div>
      <div className="-ml-1.5 text-[172px] leading-[0.92] font-extrabold tracking-[-7px] tabular-nums">
        {/* One span holds the whole time, as the prototype marks it up, so the minutes and
            the seconds read as one run and the colon as a piece of its own. */}
        <span role="timer" aria-label={`${leftMin} minutes ${leftSec} seconds left`}>
          {leftMin}
          <span data-tick={pomodoro.running || undefined}>:</span>
          {leftSec}
        </span>
      </div>
      <div className="mt-[18px] mb-[7px] flex min-w-0 gap-1.5">
        {shown.map((block, offset) => {
          const index = first + offset;
          const share = index < current ? 1 : index === current ? spent : 0;
          return (
            <div
              key={`${block.kind}-${index}`}
              role="progressbar"
              aria-label={`${blockName(block)} ${index + 1} of ${blocks.length}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(share * 100)}
              aria-current={index === current ? "step" : undefined}
              style={grow(block)}
              className="h-[6px] min-w-0 overflow-hidden rounded-[3px] bg-track"
            >
              <div className="h-full rounded-[3px] bg-acc" style={{ width: `${share * 100}%` }} />
            </div>
          );
        })}
      </div>
      <div className="flex min-w-0 gap-1.5 text-[14px] font-semibold text-sub">
        {shown.map((block, offset) => {
          const index = first + offset;
          return (
            <div
              key={`${block.kind}-${index}`}
              aria-current={index === current ? "step" : undefined}
              style={grow(block)}
              className="min-w-0"
            >
              <span className="block truncate">{`${blockName(block)} ${minutes(block)}`}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-6 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => actions.togglePomodoro()}
          data-focus={focus?.index === 0 || undefined}
          className="inline-flex h-[62px] flex-none items-center gap-2.5 rounded-[31px] border-[1.5px] border-acc bg-acc px-7 text-[18px] font-bold text-ink outline-offset-2 outline-acc data-focus:outline-3"
        >
          <Icon name={pomodoro.running ? "pause" : "play"} /> {pomodoro.running ? "Pause" : "Resume"}
        </button>
        <button
          type="button"
          onClick={() => actions.skipBlock()}
          data-focus={focus?.index === 1 || undefined}
          className="inline-flex h-[62px] flex-none items-center gap-2.5 rounded-[31px] border-[1.5px] border-control px-7 text-[18px] font-bold outline-offset-2 outline-acc data-focus:outline-3"
        >
          <Icon name="skip" /> Skip
        </button>
        <button
          type="button"
          onClick={() => actions.resetBlock()}
          data-focus={focus?.index === 2 || undefined}
          className="inline-flex h-[62px] flex-none items-center gap-2.5 rounded-[31px] border-[1.5px] border-control px-7 text-[18px] font-bold outline-offset-2 outline-acc data-focus:outline-3"
        >
          <Icon name="reset" /> Reset
        </button>
        <span className="flex-1" />
        <span className="min-w-0 truncate text-[15px] font-medium text-sub">{endsLine}</span>
      </div>
      <div className="flex-1" />
    </div>
  );
}
