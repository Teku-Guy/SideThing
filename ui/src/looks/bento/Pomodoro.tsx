import { awayLine, timerHint } from "../../components/lines";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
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
import { moreOf } from "../../data/words";
import type { Pomodoro as PomodoroData } from "../../data/types";
import type { ScreenProps } from "../registry";
import { CARD, GpuCard, LABEL, MusicCard, PcOffCard } from "./MiniCard";

/** As many 56 px rows as the blocks card has room for. A longer list gives one up to say what is hidden. */
const ROWS = 5;

/** The minus and plus beside the time. */
const STEP = "grid size-[60px] place-items-center rounded-[18px] bg-chip text-[32px] leading-none font-bold active:bg-fg/25 disabled:opacity-35";
/** Skip and Reset. */
const ROUND =
  "grid size-[54px] flex-none place-items-center rounded-full bg-chip text-[24px] outline-offset-2 outline-acc active:bg-fg/25 disabled:opacity-35 data-focus:outline-3";

/** The session, block by block: a small column per block that fills as the block goes by. */
function Blocks({ pomodoro }: { pomodoro: PomodoroData }) {
  const all = pomodoro.blocks.length;
  const { blocks, first, before, after } = blockWindow(pomodoro, all > ROWS ? ROWS - 1 : ROWS);
  const current = currentIndex(pomodoro);
  const hidden = [before > 0 ? `${before} done` : "", after > 0 ? moreOf(after, "block") : ""].filter(Boolean).join(" · ");
  return (
    <div className={`${CARD} px-4 py-2.5`}>
      <ul>
        {blocks.map((block, row) => {
          const index = first + row;
          const isCurrent = index === current;
          return (
            <li
              key={index}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex h-14 items-center justify-between gap-3 text-[16px] ${row > 0 ? "border-t border-fg/6" : ""} ${
                isCurrent ? "font-bold" : "font-medium text-sub"
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <i aria-hidden="true" className="relative h-7 w-1.5 flex-none overflow-hidden rounded-full bg-fg/20">
                  <span className="absolute inset-0 origin-top bg-acc" style={{ transform: `scaleY(${blockFill(pomodoro, index)})` }} />
                </i>
                <span className="min-w-0 truncate">{blockName(block)}</span>
              </span>
              <span className="whitespace-nowrap tabular-nums">{blockLength(block)}</span>
            </li>
          );
        })}
      </ul>
      {hidden && <div className="border-t border-fg/6 pt-3.5 text-center text-[15px] font-medium text-sub">{hidden}</div>}
    </div>
  );
}

/**
 * Bento's Pomodoro screen: a tray of cards. The block with its time and progress, the session's
 * blocks, the timer's controls, and a little of what the PC is doing. Before a block has begun the
 * dial, and the minus and plus beside the time, set its length.
 */
export function Pomodoro({ pomodoro, media, stats, actions, focus, pcOn, link, linkReason, open }: ScreenProps) {
  const away = awayLine({ pcOn, link, linkReason }, stats.pc);
  const timer = hasTimer(pomodoro);
  const ready = isReady(pomodoro);
  const setting = ready && focus?.setting === true;
  const spent = spentShare(pomodoro);
  const time = bigTime(pomodoro.leftSec);
  const block = pomodoro.blocks[currentIndex(pomodoro)];
  const minutes = block ? blockMinutes(block) : 0;
  const primary = primaryLabel(pomodoro);
  // The buddy walks just under the bar, on the edge of the bottom row of cards, and stays within
  // the time's card. That row is 752 px wide; the bar starts 25 px in and is 456 px long.
  const walked = Math.max(44, Math.min(462, 25 + spent * 456)) / 752;

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-2.5 px-6 pt-2.5 pb-3.5">
      <div className="grid min-h-0 grid-cols-[1fr_236px] gap-2.5">
        <div className={`${CARD} px-6 py-[18px] ${timer ? "" : "col-span-2"}`}>
          {timer ? (
            <>
              <div className="flex h-5 items-center justify-between gap-3">
                <span className={`${LABEL} min-w-0 text-acc`}>{blockCaption(pomodoro)}</span>
                <span className={`${LABEL} flex-none text-sub`}>{statusLine(pomodoro)}</span>
              </div>
              <div className="mt-2 flex h-[156px] items-center justify-between">
                {/* The ring says that the dial sets this figure. It stays well inside the card, and the
                    first digit stands over the left end of the bar. The figure is a little smaller while
                    the minus and plus stand beside it. */}
                <div
                  role="timer"
                  aria-label={time.spoken}
                  data-setting={setting || undefined}
                  className={`-ml-2 rounded-[20px] leading-[1.06] font-extrabold tracking-[-3px] whitespace-nowrap tabular-nums outline-acc data-setting:outline-3 ${
                    pomodoro.running || ready ? "" : "text-sub"
                  } ${ready ? "pr-1.5 text-[138px]" : "text-[152px]"}`}
                >
                  {time.text}
                  {time.unit && <span className="ml-2 text-[48px] tracking-normal text-sub">{time.unit}</span>}
                </div>
                {ready && (
                  <div className="flex flex-none flex-col gap-3">
                    <button
                      type="button"
                      aria-label={`${STEP_MIN} minutes more`}
                      disabled={minutes >= MAX_BLOCK_MIN}
                      onClick={() => actions.adjustBlockMinutes(STEP_MIN)}
                      className={STEP}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      aria-label={`${STEP_MIN} minutes less`}
                      disabled={minutes <= MIN_BLOCK_MIN}
                      onClick={() => actions.adjustBlockMinutes(-STEP_MIN)}
                      className={STEP}
                    >
                      −
                    </button>
                  </div>
                )}
              </div>
              <ProgressBar value={spent} label="Block progress" fill="acc" className="mt-5" />
              {/* Always there, so nothing moves. The buddy stands to its left before a block begins. */}
              <div className="mt-4 h-6 text-right text-[16px] font-semibold text-sub">
                {timerHint(focus)}
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col justify-center gap-2 pb-6">
              <div className="text-[44px] leading-[1.1] font-extrabold tracking-[-1px]">{noTimerWords.title}</div>
              <div className="text-[18px] text-sub">{noTimerWords.line}</div>
            </div>
          )}
        </div>
        {timer && <Blocks pomodoro={pomodoro} />}
      </div>
      <div
        className="grid min-h-0 grid-cols-[290px_minmax(0,1fr)_190px] gap-2.5"
        data-buddy-spot
        data-buddy-at="above"
        data-buddy-shift={walked}
      >
        {/* The timer's controls, in the order the dial goes through them. */}
        <div className={`${CARD} flex items-center justify-between px-3`}>
          <button
            type="button"
            aria-label={`${primary} the block`}
            disabled={!timer}
            onClick={() => actions.togglePomodoro()}
            data-focus={focus?.index === 0 || undefined}
            className="flex h-[60px] w-[140px] flex-none items-center justify-center gap-2 rounded-full bg-acc text-[18px] font-bold text-ink outline-offset-2 outline-fg active:bg-acc/75 disabled:opacity-35 data-focus:outline-3"
          >
            <Icon name={primary === "Pause" ? "pause" : "play"} className="text-[24px]" />
            {primary}
          </button>
          <button
            type="button"
            aria-label="Skip to the next block"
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
            disabled={!timer || ready}
            onClick={() => actions.resetBlock()}
            data-focus={focus?.index === 2 || undefined}
            className={ROUND}
          >
            <Icon name="reset" />
          </button>
        </div>
        {away ? (
          <PcOffCard away={away} className="col-span-2" />
        ) : (
          <>
            <MusicCard media={media} actions={actions} open={open} />
            <GpuCard stats={stats} open={open} />
          </>
        )}
      </div>
    </div>
  );
}
