import { Icon } from "../../components/Icon";
import {
  bigTime,
  blockCaption,
  blockFill,
  blockLength,
  blockMinutes,
  blockName,
  blockWindow,
  currentIndex,
  hasTimer,
  isReady,
  MAX_BLOCK_MIN,
  MIN_BLOCK_MIN,
  noTimerWords,
  primaryLabel,
  spentShare,
  statusLine,
  STEP_MIN,
} from "../../data/pomodoro";
import { fillEnd } from "../buddyWalk";
import type { ScreenProps } from "../registry";

/** Past this many blocks a segment and its name get too thin to read. The rest are counted at the ends. */
const MAX_BLOCKS = 5;
/** The bars' full width, the gap between two, and the room a "+2" takes at either end. */
const ROW = 728;
const GAP = 6;
const MORE = 44;
/** Half of the small buddy's square. Its middle stays this far inside the row, so it never hangs into the margin. */
const HALF_BUDDY = 38;
/** No bar is narrower than this, so that "Break 10" under it is never cut. */
const MIN_BAR = 72;

/**
 * How wide each bar is, in px: its share of `room` by its minutes, but at least `MIN_BAR`. What the
 * short ones are given comes off the others, so the row stays as true to the minutes as it can.
 */
function barWidths(minutes: number[], room: number): number[] {
  const narrow = new Set<number>();
  for (;;) {
    const left = room - narrow.size * MIN_BAR;
    const total = minutes.reduce((sum, each, i) => (narrow.has(i) ? sum : sum + each), 0);
    const widths = minutes.map((each, i) => (narrow.has(i) ? MIN_BAR : total > 0 ? (left * each) / total : left / minutes.length));
    const next = widths.findIndex((width, i) => width < MIN_BAR && !narrow.has(i));
    if (next < 0) return widths;
    narrow.add(next);
  }
}

/** The dial's highlight is in the text colour, so it shows on the green button as well. */
const PILL =
  "inline-flex h-[62px] flex-none items-center justify-center gap-2.5 rounded-[31px] border-[1.5px] px-7 text-[18px] font-bold outline-offset-3 outline-fg active:bg-fg active:text-bk disabled:opacity-40 data-focus:outline-4";
const QUIET = `${PILL} border-control`;
const STEP =
  "grid size-[76px] flex-none place-items-center rounded-full border-2 border-control pb-1.5 text-[46px] leading-none font-bold active:bg-fg active:text-bk disabled:opacity-30";

/**
 * Car Mode's Pomodoro screen: the block and what follows it, one very large time, one segment
 * per block with its name under it, and the three controls. Before a block has begun the time is
 * its length, with a minus and a plus beside it, and a ring while the dial sets it. Every row
 * keeps its height in every state, so nothing moves when the timer starts or stops.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const timer = hasTimer(pomodoro);
  const ready = isReady(pomodoro);
  const setting = ready && focus?.setting === true;
  const current = currentIndex(pomodoro);
  const time = bigTime(pomodoro.leftSec);
  // The colon is its own piece, so that it alone can tick.
  const [high, low] = time.text.split(":");
  const { blocks, first, before, after } = blockWindow(pomodoro, MAX_BLOCKS);
  const block = blocks[current - first];
  const length = block ? blockMinutes(block) : 0;
  const next = blocks[current - first + 1];

  const start = before > 0 ? MORE : 0;
  const width = ROW - start - (after > 0 ? MORE : 0);
  const lengths = barWidths(blocks.map(blockMinutes), width - GAP * (blocks.length - 1));
  // The big time stands right on the bars, so the buddy walks over the line above the time, level
  // with the end of the fill. That line and the row of bars are both 728 px wide.
  const filled = timer ? start + fillEnd({ lengths, current: current - first, spent: spentShare(pomodoro), width, gap: GAP }) : 0;
  const walked = Math.max(HALF_BUDDY, Math.min(ROW - HALF_BUDDY, filled)) / ROW;

  return (
    <div className="flex h-full flex-col px-9 pt-[62px]">
      <div
        data-buddy-spot
        data-buddy-at="above"
        data-buddy-shift={walked}
        className="flex h-[26px] items-center justify-between text-[18px] leading-[26px]"
      >
        <span className="min-w-0 truncate font-bold tracking-[2px] text-acc uppercase">{timer ? blockCaption(pomodoro) : ""}</span>
        {setting ? (
          <span className="ml-4 shrink-0 font-bold text-acc">Turn to set · press to start</span>
        ) : (
          <span className="ml-4 min-w-0 truncate font-medium text-sub">{next ? `Next: ${blockName(next)}, ${blockLength(next)}` : ""}</span>
        )}
      </div>
      <div className="mt-0 flex h-[150px] items-center justify-between">
        {timer ? (
          <div
            className={`-ml-[18px] flex h-[140px] items-center rounded-[20px] px-3 text-[172px] leading-none font-extrabold tracking-normal whitespace-nowrap tabular-nums outline-acc ${
              setting ? "outline-3" : ""
            } ${pomodoro.running || ready ? "" : "text-sub"}`}
          >
            <span role="timer" aria-label={time.spoken}>
              {high}
              <span data-tick={pomodoro.running || undefined}>:</span>
              {low}
              {time.unit && <span className="ml-2 text-[60px] tracking-normal text-sub">{time.unit}</span>}
            </span>
          </div>
        ) : (
          <div className="min-w-0">
            <div className="truncate text-[62px] leading-[1.15] font-extrabold tracking-[-1.5px]">{noTimerWords.title}</div>
            <div className="truncate text-[22px] font-medium text-sub">{noTimerWords.line}</div>
          </div>
        )}
        {ready && (
          <div className="flex shrink-0 gap-4">
            <button
              type="button"
              aria-label="5 minutes less"
              disabled={length <= MIN_BLOCK_MIN}
              onClick={() => actions.adjustBlockMinutes(-STEP_MIN)}
              className={STEP}
            >
              −
            </button>
            <button
              type="button"
              aria-label="5 minutes more"
              disabled={length >= MAX_BLOCK_MIN}
              onClick={() => actions.adjustBlockMinutes(STEP_MIN)}
              className={STEP}
            >
              +
            </button>
          </div>
        )}
      </div>
      <div className="mt-[22px] flex h-[34px] min-w-0 text-[16px] leading-[24px] font-semibold text-sub">
        {before > 0 && <span className="mt-[10px] w-11 shrink-0">{`+${before}`}</span>}
        <div className="flex min-w-0 flex-1 gap-1.5">
          {blocks.map((each, row) => {
            const index = first + row;
            const share = Math.round(blockFill(pomodoro, index) * 100);
            const isCurrent = index === current;
            return (
              <div
                key={`${each.kind}-${index}`}
                aria-current={isCurrent ? "step" : undefined}
                style={{ flex: `${lengths[row] ?? 1} 1 0%` }}
                className="min-w-0"
              >
                <div
                  role="progressbar"
                  aria-label={`${blockName(each)} ${index + 1} of ${pomodoro.blocks.length}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={share}
                  className="h-1.5 overflow-hidden rounded-full bg-track"
                >
                  <div className="h-full rounded-full bg-acc" style={{ width: `${share}%` }} />
                </div>
                <span className={`mt-1 block truncate ${isCurrent ? "font-extrabold text-fg" : ""}`}>
                  {`${blockName(each)} ${blockMinutes(each)}`}
                </span>
              </div>
            );
          })}
        </div>
        {after > 0 && <span className="mt-[10px] w-11 shrink-0 text-right">{`+${after}`}</span>}
      </div>
      <div className="mt-5 flex items-center gap-2.5">
        <button
          type="button"
          disabled={!timer}
          onClick={() => actions.togglePomodoro()}
          data-focus={focus?.index === 0 || undefined}
          // As wide as "Resume" needs, so the others stay put when the word changes.
          className={`${PILL} min-w-[152px] border-acc bg-acc text-ink`}
        >
          <Icon name={pomodoro.running ? "pause" : "play"} /> {primaryLabel(pomodoro)}
        </button>
        <button
          type="button"
          disabled={!timer}
          onClick={() => actions.skipBlock()}
          data-focus={focus?.index === 1 || undefined}
          className={QUIET}
        >
          <Icon name="skip" /> Skip
        </button>
        {/* Nothing to reset before a block has begun: it dims in its place. */}
        <button
          type="button"
          disabled={!timer || ready}
          onClick={() => actions.resetBlock()}
          data-focus={focus?.index === 2 || undefined}
          className={QUIET}
        >
          <Icon name="reset" /> Reset
        </button>
        <span className="h-[30px] min-w-0 flex-1 truncate text-right text-[18px] leading-[30px] font-medium text-sub tabular-nums">
          {timer ? statusLine(pomodoro) : ""}
        </span>
      </div>
    </div>
  );
}
