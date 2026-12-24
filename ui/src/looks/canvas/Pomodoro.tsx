import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import type { PomodoroBlock } from "../../data/types";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import { fillEnd } from "../buddyWalk";
import type { ScreenProps } from "../registry";

/** What a block is called in the strip under the bars: "Work", "Break". */
function blockName(block: PomodoroBlock): string {
  return block.kind === "break" ? "Break" : "Work";
}

/** A block's length as a share of the strip: odd, endless or negative reads as nothing. */
function blockShare(block: PomodoroBlock): number {
  return Number.isFinite(block.minutes) && block.minutes > 0 ? block.minutes : 0;
}

/** How many blocks the strip has room for before their names stop fitting. */
const MAX_BLOCKS = 12;

/**
 * Canvas's Pomodoro screen: the time left painted straight onto the picture, three frosted
 * pills beside it, and one bar per block along the bottom with its name under it.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const blocks = pomodoro.blocks;
  // An index that is missing, odd or past the end falls back to the first block.
  const asked = Number.isInteger(pomodoro.current) ? pomodoro.current : 0;
  const current = Math.max(0, Math.min(asked, blocks.length - 1));
  const running = blocks[current];
  const spent = elapsedShare((running?.minutes ?? 0) * 60, pomodoro.leftSec);
  const shown = blocks.slice(0, MAX_BLOCKS);
  const endsAt = pomodoro.endsAt.trim();
  // The one line above the time: what is running, which block it is, and when it ends.
  // A block or an end time that is not there drops out instead of leaving a bare "of 0".
  const kicker = [
    running ? blockName(running) : "No block",
    running ? `${current + 1} of ${blocks.length}` : "",
    endsAt ? `ends ${endsAt}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  // The bars run right under the big time, so the buddy walks over the hills above this row
  // instead, level with the end of the fill. The row and the bars are both 736 px wide.
  const walked = fillEnd({ lengths: shown.map((block) => blockShare(block) || 1), current, spent, width: 736, gap: 6 }) / 736;
  const [leftMin, leftSec] = timeLeft(pomodoro.leftSec).split(":");

  return (
    <div className="relative flex h-full flex-col justify-end px-8 leading-[normal]">
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={walked} className="flex items-end justify-between">
        <div className="min-w-0">
          <div className="truncate text-[14px] font-bold tracking-[1.8px] text-sub uppercase">
            {kicker}
          </div>
          <div className="-ml-[5px] text-[150px] leading-[.98] font-extrabold tracking-[-6px] text-shadow-num tabular-nums">
            <span role="timer" aria-label={`${leftMin} minutes ${leftSec} seconds left`}>
              {timeLeft(pomodoro.leftSec)}
            </span>
          </div>
        </div>
        <div className="flex flex-none gap-2.5 pb-[18px]">
          <button
            type="button"
            onClick={() => actions.togglePomodoro()}
            data-focus={focus?.index === 0 || undefined}
            className="inline-flex h-[62px] flex-none items-center gap-2.5 rounded-[31px] bg-acc px-[26px] text-[17px] font-bold text-ink outline-offset-2 outline-acc data-focus:outline-3"
          >
            <Icon name={pomodoro.running ? "pause" : "play"} />
            {pomodoro.running ? "Pause" : "Resume"}
          </button>
          <button
            type="button"
            aria-label="Skip to the next block"
            onClick={() => actions.skipBlock()}
            data-focus={focus?.index === 1 || undefined}
            className="inline-flex h-[62px] flex-none items-center justify-center gap-2.5 rounded-[31px] border border-frost-line bg-frost px-[18px] text-[17px] font-bold backdrop-blur-[20px] outline-offset-2 outline-acc data-focus:outline-3"
          >
            <Icon name="skip" />
          </button>
          <button
            type="button"
            aria-label="Restart the block"
            onClick={() => actions.resetBlock()}
            data-focus={focus?.index === 2 || undefined}
            className="inline-flex h-[62px] flex-none items-center justify-center gap-2.5 rounded-[31px] border border-frost-line bg-frost px-[18px] text-[17px] font-bold backdrop-blur-[20px] outline-offset-2 outline-acc data-focus:outline-3"
          >
            <Icon name="reset" />
          </button>
        </div>
      </div>
      <div className="mt-3.5 flex gap-1.5">
        {shown.map((block, index) => (
          // A block's share of the strip comes from its minutes, so it is set in the style:
          // a Tailwind class cannot carry a number the data only knows when the screen draws.
          <div key={`${block.kind}-${index}`} className="min-w-0" style={{ flex: blockShare(block) || 1 }}>
            <ProgressBar
              value={index === current ? spent : 0}
              label={`${blockName(block)} ${index + 1} progress`}
              className="h-[5px] rounded-[3px]"
            />
          </div>
        ))}
      </div>
      <div className="flex h-9 gap-1.5 pt-[7px] text-[14px] font-semibold text-fg/70">
        {shown.map((block, index) => (
          <div
            key={`${block.kind}-${index}`}
            aria-current={index === current ? "step" : undefined}
            className="min-w-0 truncate"
            style={{ flex: blockShare(block) || 1 }}
          >
            {`${blockName(block)} ${blockShare(block)}`}
          </div>
        ))}
      </div>
    </div>
  );
}
