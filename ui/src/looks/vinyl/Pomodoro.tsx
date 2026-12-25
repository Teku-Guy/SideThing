import { awayLine, timerHint } from "../../components/lines";
import { Icon } from "../../components/Icon";
import {
  MAX_BLOCK_MIN,
  MIN_BLOCK_MIN,
  STEP_MIN,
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
  noTimerWords,
  primaryLabel,
  spentShare,
  statusLine,
} from "../../data/pomodoro";
import { DONE, moreOf } from "../../data/words";
import type { ScreenProps } from "../registry";

/** Rows of blocks the dial's height has room for; the rest would push past the record. */
const VISIBLE_BLOCKS = 4;

/** The dial's highlight: a ring in the text colour, so it also shows round the accent button. */
const RING = "outline-offset-4 outline-fg data-focus:outline-4";
/** A round outlined control: filled with the accent while it is pressed. */
const ROUND =
  "grid flex-none place-items-center rounded-full border-[1.5px] border-fg/35 active:border-acc active:bg-acc active:text-ink disabled:pointer-events-none disabled:opacity-35";

/**
 * Vinyl's Pomodoro screen: the time left inside a dial of ticks with the gone part swept in the
 * accent, and beside it the list of blocks over the three controls. Before a block has begun
 * the dial also holds a minus and a plus, to set how long it will run.
 */
export function Pomodoro({ pomodoro, stats, actions, focus, pcOn, link, linkReason }: ScreenProps) {
  const away = awayLine({ pcOn, link, linkReason }, stats.pc);
  const hint = timerHint(focus);
  const timer = hasTimer(pomodoro);
  const ready = isReady(pomodoro);
  const setting = ready && focus?.setting === true;
  const current = currentIndex(pomodoro);
  const block = pomodoro.blocks?.[current];
  const minutes = block ? blockMinutes(block) : 0;
  const spent = spentShare(pomodoro);
  // The dial is a clock: the share gone is the share of the circle swept in the accent.
  const sweep = `${Math.round(spent * 360 * 100) / 100}deg`;
  const time = bigTime(pomodoro.leftSec);
  const label = primaryLabel(pomodoro);
  const list = blockWindow(pomodoro, VISIBLE_BLOCKS);
  const currentRow = current - list.first;
  // The blocks there is no room for. The ones before are over, so they never count as "more".
  const hidden = [
    list.before > 0 ? `${list.before} ${list.before === 1 ? "block" : "blocks"} ${DONE.toLowerCase()}` : "",
    list.after > 0 ? moreOf(list.after, "block") : "",
  ].filter(Boolean);

  return (
    <div className="flex h-full flex-col justify-center px-9 pt-2">
      <div data-parts className="grid grid-cols-[316px_1fr] items-center gap-10">
        <div className="relative size-[316px] flex-none rounded-full" style={{ backgroundImage: "var(--st-dial-ticks)" }}>
          <div
            className="absolute inset-0 rounded-full"
            // The sweep is built here, not kept as a token: a token is worked out where the look
            // declares it, so an angle set on this element would never reach it.
            style={{
              backgroundImage: `conic-gradient(var(--st-acc) 0 ${sweep}, transparent ${sweep})`,
              maskImage: "var(--st-dial-sweep-mask)",
              WebkitMaskImage: "var(--st-dial-sweep-mask)",
            }}
          />
          <div className="absolute inset-[14px] flex flex-col items-center justify-center rounded-full bg-bk text-center">
            {timer ? (
              <>
                <div className="max-w-full truncate text-[14px] font-bold tracking-[1.6px] text-acc uppercase">{blockCaption(pomodoro)}</div>
                <div
                  role="timer"
                  aria-label={time.spoken}
                  className={`relative max-w-full text-[84px] leading-[1.08] font-extrabold tracking-normal whitespace-nowrap tabular-nums ${
                    // The dial is setting this number: it takes the accent. No line under it, which
                    // would read as a full progress bar beside the ones in the list.
                    setting ? "text-acc" : pomodoro.running || ready ? "" : "text-sub"
                  }`}
                >
                  {time.text}
                  {time.unit && <span className="ml-1 text-[32px] tracking-normal">{time.unit}</span>}
                </div>
                {/* Always there and always this high, so nothing moves when its words change. */}
                <div className="h-[23px] max-w-full truncate text-[15px] leading-[23px] font-medium text-sub">{statusLine(pomodoro)}</div>
                {ready && (
                  <div className="absolute inset-x-0 bottom-3 flex justify-center gap-4">
                    <button
                      type="button"
                      aria-label={`${STEP_MIN} minutes less`}
                      disabled={minutes <= MIN_BLOCK_MIN}
                      onClick={() => actions.adjustBlockMinutes(-STEP_MIN)}
                      className={`${ROUND} size-[50px] text-[28px] leading-none font-semibold`}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      aria-label={`${STEP_MIN} minutes more`}
                      disabled={minutes >= MAX_BLOCK_MIN}
                      onClick={() => actions.adjustBlockMinutes(STEP_MIN)}
                      className={`${ROUND} size-[50px] text-[28px] leading-none font-semibold`}
                    >
                      +
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="text-[30px] leading-tight font-extrabold">{noTimerWords.title}</div>
                <div className="mt-2 text-[15px] font-medium text-sub">{noTimerWords.line}</div>
              </>
            )}
          </div>
        </div>
        <div data-parts className="relative min-w-0">
          {/* The buddy goes with the block that is running and walks along as it goes by: over the list
              while that is the first row, and on the row itself further down. */}
          <ul data-buddy-spot={currentRow <= 0 || undefined} data-buddy-at="above" data-buddy-shift={spent}>
            {list.blocks.map((item, row) => {
              const index = list.first + row;
              const isCurrent = index === current;
              const fill = blockFill(pomodoro, index);
              return (
                <li
                  key={index}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`relative flex h-12 min-w-0 items-center justify-between border-b border-rule text-[17px] ${
                    isCurrent ? "font-bold text-fg" : "font-medium text-sub"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <i aria-hidden="true" className={`size-2 flex-none rounded-full ${isCurrent || fill >= 1 ? "bg-acc" : "bg-line"}`} />
                    <span className="min-w-0 truncate">{blockName(item)}</span>
                  </span>
                  <span className="tabular-nums">{blockLength(item)}</span>
                  {/* The rule under a row fills as its block goes by. */}
                  <i aria-hidden="true" className="absolute -bottom-px left-0 h-0.5 bg-acc" style={{ width: `${fill * 100}%` }} />
                  {/* The stretch where the buddy can stand clear of the name and the length of this row and the one above. */}
                  {isCurrent && row > 0 && (
                    <i aria-hidden="true" data-buddy-spot data-buddy-at="above" data-buddy-shift={spent} className="absolute right-[124px] -bottom-px left-[144px] h-0" />
                  )}
                </li>
              );
            })}
          </ul>
          <div className="mt-[26px] flex items-center gap-3.5">
            <button
              type="button"
              aria-label={`${label} the block`}
              disabled={!timer}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className={`flex h-16 w-[148px] flex-none items-center justify-center gap-2.5 rounded-full bg-acc text-[19px] font-bold text-ink active:bg-fg active:text-bk disabled:opacity-35 ${RING}`}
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
              className={`${ROUND} ${RING} size-[62px] text-[22px]`}
            >
              <Icon name="skip" />
            </button>
            <button
              type="button"
              aria-label="Restart the block"
              disabled={!timer || ready}
              onClick={() => actions.resetBlock()}
              data-focus={focus?.index === 2 || undefined}
              className={`${ROUND} ${RING} size-[62px] text-[22px]`}
            >
              <Icon name="reset" />
            </button>
          </div>
          {/* Hung under the controls, so it takes no room and nothing moves when it comes or goes. */}
          <div className="absolute inset-x-0 top-full mt-3 flex justify-between gap-3 text-[15px] leading-5 font-semibold whitespace-nowrap text-sub">
            <div className="min-w-0">
              {hint && <div>{hint}</div>}
              {away && <div className="truncate">{away}</div>}
            </div>
            <div className="flex-none text-right">
              {hidden.map((words) => (
                <div key={words}>{words}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
