import { timerHint } from "../../components/lines";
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
import { moreOf } from "../../data/words";
import type { ScreenProps } from "../registry";

/**
 * The most block rows the column between the lens and the bar has room for: the rows are
 * 56 px with 8 px between them, and the bar under them takes 88 px, so the fifth row is the
 * last that fits the 404 px the screen leaves over.
 */
const MAX_ROWS = 5;

/** With more rows than this they reach up to the tabs, and the buddy has no room on them. */
const WALK_ROWS = 3;

/**
 * How near an end of the rows the buddy's middle may come, as a share of their width: half of the
 * buddy, and a little for the round end of the row. Nearer than that it would hang off the row.
 */
const WALK_END = 0.12;

/** Skip and Reset: round targets on the bar of glass. */
const ROUND =
  "grid size-14 flex-none place-items-center rounded-full text-[26px] -outline-offset-3 outline-acc data-focus:bg-chip data-focus:outline-3 disabled:opacity-40";

/** Minus and plus, in the foot of the lens. */
const STEP = "grid size-[52px] place-items-center rounded-full bg-chip text-[30px] leading-none font-semibold disabled:opacity-40";

/**
 * Liquid's Pomodoro: a round lens of glass with the time left inside it, the blocks of the
 * session as rows of glass beside it, and the controls in one long bar of glass. Before a block
 * begins the lens is a dial: the time moves up to make room for minus and plus, and a ring round
 * the glass says that turning the dial sets it. The wallpaper and the glass itself come from
 * Backdrop.tsx and glass.css.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const timer = hasTimer(pomodoro);
  const ready = isReady(pomodoro);
  const current = currentIndex(pomodoro);
  const { blocks, first, before, after } = blockWindow(pomodoro, MAX_ROWS);
  const hidden = before + after;
  // The buddy walks over the rows as the block goes by, or stands on top of the lens if the rows
  // leave it no room. Inside the rim it would stand beside the time.
  const spent = spentShare(pomodoro);
  const onRows = timer && hidden === 0 && blocks.length <= WALK_ROWS;
  const hint = timerHint(focus);
  const time = bigTime(pomodoro.leftSec);
  const primary = primaryLabel(pomodoro);
  const running = pomodoro.blocks?.[current];
  const minutes = running ? blockMinutes(running) : 0;

  return (
    <div className="flex h-full flex-col px-7 pt-3 [text-shadow:var(--st-text-shadow)]">
      <div className="grid grow grid-cols-[296px_1fr] items-center gap-[30px] pb-3">
        {/* The time, in a round lens of glass that bends the wallpaper hardest. */}
        <div
          data-buddy-spot={!onRows || undefined}
          data-buddy-at="above"
          data-focus={focus?.setting || undefined}
          className="lg lg-lens lg-blur size-[296px] rounded-full text-center outline-offset-4 outline-acc data-focus:outline-3"
        >
          {/* `lg` places its own children, so what is laid out by hand sits one level further in. */}
          <div className="size-full">
            {timer ? (
              <div className={`lg-shift absolute inset-x-4 top-[82px] ${ready ? "-translate-y-[36px]" : ""}`}>
                <div className="truncate text-[14px] leading-[18px] font-bold tracking-[1.2px] text-meta uppercase">{blockCaption(pomodoro)}</div>
                <div
                  role="timer"
                  aria-label={time.spoken}
                  className={`h-[92px] text-[82px] leading-[92px] font-bold tracking-[-1px] whitespace-nowrap tabular-nums ${
                    pomodoro.running || ready ? "" : "text-fg/60"
                  }`}
                >
                  {time.text}
                  {time.unit && <span className="ml-1 text-[34px] leading-none tracking-normal">{time.unit}</span>}
                </div>
                <div className="h-[22px] truncate text-[16px] leading-[22px] font-semibold text-clock">{(!ready && hint) || statusLine(pomodoro)}</div>
              </div>
            ) : (
              <div className="grid size-full place-content-center px-8">
                <div className="text-[28px] leading-[1.2] font-bold">{noTimerWords.title}</div>
                <div className="mt-1 text-[15px] font-semibold text-clock">{noTimerWords.line}</div>
              </div>
            )}
            {ready && (
              <>
                <div className="absolute inset-x-6 top-[179px] h-5 text-[14px] leading-5 font-semibold whitespace-nowrap text-clock">
                  {hint}
                </div>
                <div className="absolute inset-x-0 top-[208px] flex justify-center gap-4">
                  <button
                    type="button"
                    aria-label="5 minutes less"
                    disabled={minutes <= MIN_BLOCK_MIN}
                    onClick={() => actions.adjustBlockMinutes(-STEP_MIN)}
                    className={STEP}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    aria-label="5 minutes more"
                    disabled={minutes >= MAX_BLOCK_MIN}
                    onClick={() => actions.adjustBlockMinutes(STEP_MIN)}
                    className={STEP}
                  >
                    +
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="min-w-0">
          <div data-buddy-spot={onRows || undefined} data-buddy-at="above" data-buddy-shift={Math.max(WALK_END, Math.min(1 - WALK_END, spent))} className="grid gap-2">
            {blocks.map((block, row) => {
              const index = first + row;
              const isCurrent = index === current;
              const fill = blockFill(pomodoro, index);
              return (
                <div
                  key={index}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`lg flex h-14 min-w-0 items-center justify-between rounded-[28px] px-[22px] text-[17px] font-semibold ${isCurrent ? "on" : ""}`}
                >
                  {fill > 0 && (
                    <i aria-hidden="true" className="lg-fill">
                      {/* A bar as long as the row, slid in from the left, so that its end stays round. */}
                      <i
                        className={`block size-full rounded-full ${isCurrent ? "bg-(--st-block-fill)" : "bg-fg/10"}`}
                        style={{ transform: `translateX(${(fill - 1) * 100}%)` }}
                      />
                    </i>
                  )}
                  <span className="min-w-0 truncate">{blockName(block)}</span>
                  <span className="flex-none whitespace-nowrap tabular-nums">{blockLength(block)}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex items-center gap-2.5">
            <div className="lg inline-flex h-[72px] flex-none items-center gap-2 rounded-[36px] px-2">
              <button
                type="button"
                aria-label={`${primary} the block`}
                disabled={!timer}
                onClick={() => actions.togglePomodoro()}
                data-focus={focus?.index === 0 || undefined}
                className="lg-main flex h-14 w-[132px] flex-none items-center justify-center gap-2 rounded-full bg-acc text-[18px] font-bold text-ink [box-shadow:var(--st-lift)] [text-shadow:none] outline-offset-3 outline-acc data-focus:outline-3 disabled:opacity-50"
              >
                <Icon name={pomodoro.running ? "pause" : "play"} className="text-[24px]" />
                {primary}
              </button>
              <button
                type="button"
                aria-label="Skip to the next block"
                data-press="tint"
                disabled={!timer}
                onClick={() => actions.skipBlock()}
                data-focus={focus?.index === 1 || undefined}
                className={ROUND}
              >
                <Icon name="skip" />
              </button>
              <button
                type="button"
                aria-label="Reset the block"
                data-press="tint"
                disabled={!timer || ready}
                onClick={() => actions.resetBlock()}
                data-focus={focus?.index === 2 || undefined}
                className={ROUND}
              >
                <Icon name="reset" />
              </button>
            </div>
            {hidden > 0 && (
              <div className="lg lg-small rounded-[24px] px-3 py-1.5 text-center text-[14px] leading-5 font-semibold whitespace-nowrap">
                {before > 0 && <span className="block">{`${before} done`}</span>}
                {after > 0 && <span className="block">{moreOf(after, "block")}</span>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
