import { timerHint } from "../../components/lines";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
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
import { moreOf } from "../../data/words";
import { barWidths } from "../barWidths";
import { fillEnd } from "../buddyWalk";
import type { ScreenProps } from "../registry";

/** How many blocks the strip has room for, and how many once it also says that some are hidden. */
const ROOM = 6;
const ROOM_WITH_MORE = 5;
/** The strip's width, the gap between two bars, and the room the count of hidden blocks takes at either end, in px. */
const STRIP = 736;
const GAP = 6;
const MORE = 36;
/** No bar is narrower than this, so that "Break 10 min" under it is never cut. */
const MIN_BAR = 96;

/** Every control here is 62 px high. The dial's ring stands clear of it, so it shows on white too. */
const CONTROL =
  "flex h-[62px] flex-none items-center justify-center rounded-[31px] text-[17px] font-bold outline-offset-3 outline-acc data-focus:outline-4 disabled:opacity-40";
const FROSTED = `${CONTROL} border border-frost-line bg-frost backdrop-blur-[20px] enabled:active:bg-fg/35`;

/**
 * Canvas's Pomodoro screen: the time left painted straight onto the picture, the frosted
 * controls beside it, and one bar per block along the bottom with its name under it. Before a
 * block has begun there are two more pills, which make it shorter or longer, and the time is
 * ringed while the dial sets it.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const timer = hasTimer(pomodoro);
  const ready = isReady(pomodoro);
  const setting = ready && focus?.setting === true;
  const paused = timer && !ready && !pomodoro.running;
  const time = bigTime(pomodoro.leftSec);
  const label = primaryLabel(pomodoro);
  const hint = timerHint(focus);

  const room = pomodoro.blocks.length > ROOM ? ROOM_WITH_MORE : ROOM;
  const { blocks, first, before, after } = blockWindow(pomodoro, room);
  const current = currentIndex(pomodoro);
  const running = pomodoro.blocks[current];
  const minutes = running ? blockMinutes(running) : 0;
  // The bars run right under the big time, so the buddy walks over the hills above this row
  // instead, level with the end of the fill.
  const start = before > 0 ? MORE + GAP : 0;
  const width = STRIP - start - (after > 0 ? MORE + GAP : 0);
  // A bar is as long as its block, but never too short for its name under it.
  const lengths = barWidths(blocks.map(blockMinutes), width - GAP * (blocks.length - 1), MIN_BAR);
  const walked = timer ? (start + fillEnd({ lengths, current: current - first, spent: spentShare(pomodoro), width, gap: GAP })) / STRIP : 0.5;

  return (
    <div className="relative flex h-full flex-col justify-end px-8 leading-[normal]">
      {/* The space at the top is the buddy's clearance: it stands on this edge. */}
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={walked} className="flex items-end justify-between pt-2.5">
        {timer ? (
          <div className="min-w-0">
            <div className="truncate text-[14px] font-bold tracking-[1.8px] text-sub uppercase">{blockCaption(pomodoro)}</div>
            <div className="mt-0.5 h-6 text-[18px] leading-6 font-semibold whitespace-nowrap">
              {statusLine(pomodoro)}
              {hint && <span className="text-sub">{` · ${hint}`}</span>}
            </div>
            <div className="relative -ml-[5px] w-fit text-[144px] leading-[1.02] font-extrabold tracking-normal whitespace-nowrap text-shadow-num tabular-nums">
              {setting && <span aria-hidden="true" className="absolute -right-3 -left-1.5 top-[7px] bottom-[7px] rounded-look border-3 border-acc bg-frost" />}
              <span role="timer" aria-label={time.spoken} className={`relative ${paused ? "text-fg/55" : ""}`}>
                {time.text}
                {time.unit && <span className="ml-2 text-[56px] tracking-normal">{time.unit}</span>}
              </span>
            </div>
          </div>
        ) : (
          <div className="min-w-0 pb-[18px]">
            <div className="text-[52px] leading-[1.15] font-extrabold tracking-[-1px] text-shadow-num">{noTimerWords.title}</div>
            <div className="text-[18px] leading-6 font-semibold text-sub">{noTimerWords.line}</div>
          </div>
        )}
        <div className="flex flex-none flex-col gap-2.5 pb-[18px]">
          {ready && (
            <div className="flex gap-2.5">
              <button
                type="button"
                aria-label={`${STEP_MIN} minutes less`}
                disabled={minutes <= MIN_BLOCK_MIN}
                onClick={() => actions.adjustBlockMinutes(-STEP_MIN)}
                className={`${FROSTED} w-[142px] gap-2`}
              >
                <span className="text-[30px] leading-none">−</span>
                {STEP_MIN} min
              </button>
              <button
                type="button"
                aria-label={`${STEP_MIN} minutes more`}
                disabled={minutes >= MAX_BLOCK_MIN}
                onClick={() => actions.adjustBlockMinutes(STEP_MIN)}
                className={`${FROSTED} w-[142px] gap-2`}
              >
                <span className="text-[30px] leading-none">+</span>
                {STEP_MIN} min
              </button>
            </div>
          )}
          <div className="flex gap-2.5">
            <button
              type="button"
              disabled={!timer}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className={`${CONTROL} w-[150px] gap-2.5 bg-acc text-ink enabled:active:bg-acc/70`}
            >
              <Icon name={pomodoro.running && timer ? "pause" : "play"} />
              {label}
            </button>
            <button
              type="button"
              aria-label="Skip to the next block"
              disabled={!timer}
              onClick={() => actions.skipBlock()}
              data-focus={focus?.index === 1 || undefined}
              className={`${FROSTED} w-[62px]`}
            >
              <Icon name="skip" className="text-[26px]" />
            </button>
            {/* A block that has not begun has nothing to reset. The button keeps its place. */}
            <button
              type="button"
              aria-label="Reset the block"
              disabled={!timer || ready}
              onClick={() => actions.resetBlock()}
              data-focus={focus?.index === 2 || undefined}
              className={`${FROSTED} w-[62px]`}
            >
              <Icon name="reset" className="text-[26px]" />
            </button>
          </div>
        </div>
      </div>
      <div className="mt-3.5 flex h-[41px] gap-1.5 text-[14px] font-semibold text-sub">
        {before > 0 && <More count={before} word="done" said={`${before} done`} />}
        {blocks.map((block, row) => {
          const index = first + row;
          return (
            // A block's share of the strip comes from its minutes, so it is set in the style:
            // a Tailwind class cannot carry a number the data only knows when the screen draws.
            <div
              key={`${block.kind}-${index}`}
              aria-current={index === current ? "step" : undefined}
              className="min-w-0 aria-[current]:text-fg"
              style={{ flex: lengths[row] }}
            >
              <ProgressBar value={blockFill(pomodoro, index)} label={`${blockName(block)} ${index + 1} progress`} className="h-[5px] rounded-[3px]" />
              <div className={`truncate pt-[7px] ${index === current ? "font-extrabold" : ""}`}>{`${blockName(block)} ${blockLength(block)}`}</div>
            </div>
          );
        })}
        {after > 0 && <More count={after} word="more" said={moreOf(after, "block")} />}
      </div>
    </div>
  );
}

/** How many blocks are hidden at this end of the strip: the ones before are done, the ones after are to come. */
function More({ count, word, said }: { count: number; word: "done" | "more"; said: string }) {
  return (
    <div className={`-mt-[5px] w-9 flex-none leading-[17px] ${word === "more" ? "text-right" : ""}`}>
      <span className="sr-only">{said}</span>
      <span aria-hidden="true">
        {word === "more" ? `+${count}` : count}
        <br />
        {word}
      </span>
    </div>
  );
}
