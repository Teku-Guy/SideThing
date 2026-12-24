import { Icon } from "../../components/Icon";
import type { PomodoroBlock } from "../../data/types";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import { dialCorner } from "../buddyWalk";
import type { ScreenProps } from "../registry";

/** What a block is called in a line: "Work", "Break". */
function blockName(block: PomodoroBlock): string {
  return block.kind === "break" ? "Break" : "Work";
}

/** A block's length as its line writes it: "50 min". A length that is not a number reads as 0. */
function blockMinutes(block: PomodoroBlock): string {
  return `${Number.isFinite(block.minutes) ? Math.max(0, Math.round(block.minutes)) : 0} min`;
}

/**
 * The most block rows the column between the lens and the bar has room for: the rows are
 * 56 px with 8 px between them, and the bar under them takes 88 px, so the fifth row is the
 * last that fits the 404 px the screen leaves over.
 */
const MAX_ROWS = 5;

/** With more rows than this they reach up to the tabs, and the buddy has no room on them. */
const WALK_ROWS = 3;

/**
 * Liquid's Pomodoro: a round lens of glass with the time left inside it, the blocks of the
 * session as rows of glass beside it, and the controls in one long bar of glass. The wallpaper
 * and the glass itself come from Backdrop.tsx and glass.css.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const blocks = pomodoro.blocks;
  // An index that is missing, odd or past the end falls back to the first block.
  const asked = Number.isInteger(pomodoro.current) ? pomodoro.current : 0;
  const current = Math.max(0, Math.min(asked, blocks.length - 1));
  const running = blocks[current];
  // The buddy walks over the rows as the block goes by, or round the lens if there are too many.
  const spent = elapsedShare((running?.minutes ?? 0) * 60, pomodoro.leftSec);
  const onRows = blocks.length > 0 && blocks.length <= WALK_ROWS;
  // The prototype writes the time as three pieces with the colon between them, so it is marked
  // up the same way and the minutes and seconds read as one run.
  const [leftMin, leftSec] = timeLeft(pomodoro.leftSec).split(":");
  const blockLine = running ? `${blockName(running)} · ${current + 1} of ${blocks.length}` : "No block";
  // No end time known (the stand-in has none after a skip): show nothing, not a bare "Ends".
  const endsLine = pomodoro.endsAt.trim() ? `Ends ${pomodoro.endsAt.trim()}` : "";

  return (
    <div className="flex h-full flex-col px-7 pt-3 [text-shadow:var(--st-text-shadow)]">
      <div className="grid grow grid-cols-[296px_1fr] items-center gap-[30px] pb-3">
        {/* The time, in a round lens of glass that bends the wallpaper hardest. */}
        <div data-buddy-spot={!onRows || undefined} data-buddy-at={dialCorner(spent)} className="lg lens grid size-[296px] place-content-center rounded-full text-center">
          {/* Capped so a long name never grows past the circle; the circle is 296 px across and
              the words reach 128 px tall, so they stay inside 264 px of its widest chord. */}
          <div className="max-w-[264px]">
            <div className="truncate text-[14px] font-bold tracking-[1.2px] text-meta uppercase">
              {blockLine}
            </div>
            <div className="whitespace-nowrap text-[86px] font-bold tracking-[-3px] tabular-nums leading-[1.08]">
              <span role="timer" aria-label={`${leftMin} minutes ${leftSec} seconds left`}>
                {leftMin}
                <span>:</span>
                {leftSec}
              </span>
            </div>
            <div className="truncate text-[15px] font-medium text-clock">{endsLine}</div>
          </div>
        </div>
        <div className="min-w-0">
          <div data-buddy-spot={onRows || undefined} data-buddy-at="above" data-buddy-shift={spent} className="grid gap-2">
            {blocks.slice(0, MAX_ROWS).map((block, index) => (
              <div
                key={`${block.kind}-${index}`}
                aria-current={index === current ? "step" : undefined}
                className={`lg flex h-14 min-w-0 items-center justify-between rounded-[28px] px-[22px] text-[17px] font-semibold ${
                  index === current ? "on" : ""
                }`}
              >
                <span className="min-w-0 truncate">{blockName(block)}</span>
                <span className="flex-none whitespace-nowrap tabular-nums">{blockMinutes(block)}</span>
              </div>
            ))}
          </div>
          <div className="lg mt-4 inline-flex h-[72px] items-center gap-1 rounded-[36px] px-2">
            <button
              type="button"
              aria-label={pomodoro.running ? "Pause the block" : "Resume the block"}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className="grid size-14 flex-none place-items-center rounded-full bg-acc text-[26px] text-ink shadow-[0_4px_14px_black] shadow-shade/25 outline-offset-2 outline-acc data-focus:outline-3"
            >
              <Icon name={pomodoro.running ? "pause" : "play"} />
            </button>
            <button
              type="button"
              aria-label="Skip to the next block"
              onClick={() => actions.skipBlock()}
              data-focus={focus?.index === 1 || undefined}
              className="grid size-14 flex-none place-items-center text-[26px] rounded-full -outline-offset-4 outline-acc data-focus:outline-3"
            >
              <Icon name="skip" />
            </button>
            <button
              type="button"
              aria-label="Restart the block"
              onClick={() => actions.resetBlock()}
              data-focus={focus?.index === 2 || undefined}
              className="grid size-14 flex-none place-items-center text-[26px] rounded-full -outline-offset-4 outline-acc data-focus:outline-3"
            >
              <Icon name="reset" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
