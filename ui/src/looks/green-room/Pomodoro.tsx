import { Icon } from "../../components/Icon";
import { awayLine, timerHint } from "../../components/lines";
import { MiniPlayer } from "../../components/MiniPlayer";
import { PlayingBars } from "../../components/PlayingBars";
import { ProgressBar } from "../../components/ProgressBar";
import {
  bigTime,
  blockCaption,
  blockLength,
  blockName,
  blockWindow,
  currentIndex,
  hasTimer,
  isReady,
  MAX_BLOCK_MIN,
  MIN_BLOCK_MIN,
  noTimerWords,
  primaryLabel,
  sessionLength,
  sessionOver,
  spentShare,
  statusLine,
  STEP_MIN,
} from "../../data/pomodoro";
import type { ScreenProps } from "../registry";

/** The card has room for this many blocks above the mini player. */
const ROWS = 5;

/** The dial's highlight: a ring in the text colour, so it never melts into the green button. */
const RING = "outline-offset-3 outline-fg data-focus:outline-4";
const ROUND = `grid size-14 flex-none place-items-center rounded-full bg-chip active:bg-fg/25 disabled:opacity-35 ${RING}`;

/** The Pomodoro screen: the time left or the length to run, the controls, and the list of blocks. */
export function PomodoroScreen({ pomodoro, media, stats, actions, focus, pcOn, link, linkReason, open }: ScreenProps) {
  const set = hasTimer(pomodoro);
  const ready = isReady(pomodoro);
  const setting = ready && focus?.setting === true;
  const hint = timerHint(focus);
  const paused = set && !ready && !pomodoro.running;
  const current = currentIndex(pomodoro);
  const minutes = pomodoro.blocks?.[current]?.minutes ?? 0;
  const spent = spentShare(pomodoro);
  const time = bigTime(pomodoro.leftSec);
  const label = primaryLabel(pomodoro);
  const { blocks, first, before, after } = blockWindow(pomodoro, ROWS);
  // Once the whole session has ended every block is done, wherever the list stands.
  const over = sessionOver(pomodoro);
  const done = over ? before + after : before;
  const toCome = over ? 0 : after;
  const hidden = [done > 0 ? `${done} done` : "", toCome > 0 ? `${toCome} to come` : ""].filter(Boolean).join(" · ");

  return (
    <div className="relative h-full px-7 pt-2.5">
      <div className="grid h-[356px] grid-cols-[1fr_272px] items-center gap-6">
        <div className="min-w-0">
          <div
            className="truncate text-[14px] leading-[20px] font-bold tracking-[1.4px] text-sub uppercase"
          >
            {set ? blockCaption(pomodoro) : "Pomodoro"}
          </div>
          <div className="flex h-[138px] items-center justify-between">
            {set ? (
              <div
                className={`-ml-4 rounded-[14px] px-2 text-[132px] leading-[1] font-extrabold tracking-[-0.5px] whitespace-nowrap tabular-nums outline-fg ${
                  setting ? "outline-3" : ""
                } ${paused ? "text-sub" : ""}`}
              >
                <span role="timer" aria-label={time.spoken}>
                  {time.text}
                </span>
                {time.unit && <span className="ml-1 text-[44px] tracking-normal text-sub">{time.unit}</span>}
              </div>
            ) : (
              <div className="truncate text-[52px] font-extrabold tracking-[-1.4px]">{noTimerWords.title}</div>
            )}
            {ready && (
              <div className="flex flex-none flex-col gap-3 text-[32px] leading-none font-bold">
                <button
                  type="button"
                  aria-label={`${STEP_MIN} minutes more`}
                  disabled={minutes >= MAX_BLOCK_MIN}
                  onClick={() => actions.adjustBlockMinutes(STEP_MIN)}
                  className={ROUND}
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label={`${STEP_MIN} minutes less`}
                  disabled={minutes <= MIN_BLOCK_MIN}
                  onClick={() => actions.adjustBlockMinutes(-STEP_MIN)}
                  className={ROUND}
                >
                  −
                </button>
              </div>
            )}
          </div>
          <ProgressBar value={spent} label="Block progress" fill="acc" className="mt-2.5" />
          {/* Always here and always this high, so nothing moves when its words change. */}
          <div className="mt-2.5 mb-4 flex h-6 items-center justify-between gap-3 text-[17px] leading-[24px] whitespace-nowrap">
            <span className="font-bold tabular-nums">{set ? statusLine(pomodoro) : noTimerWords.line}</span>
            {hint && <span className="font-medium text-sub">{hint}</span>}
          </div>
          <div className="flex items-center gap-4 text-[26px]">
            <button
              type="button"
              aria-label={`${label} the block`}
              disabled={!set}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className={`flex h-16 w-[172px] flex-none items-center justify-center gap-2.5 rounded-full bg-acc text-ink active:opacity-75 disabled:opacity-35 ${RING}`}
            >
              <Icon name={pomodoro.running ? "pause" : "play"} />
              <span className="text-[21px] font-bold">{label}</span>
            </button>
            <button
              type="button"
              aria-label="Skip to the next block"
              disabled={!set}
              onClick={() => actions.skipBlock()}
              data-focus={focus?.index === 1 || undefined}
              className={ROUND}
            >
              <Icon name="skip" />
            </button>
            {/* A block that has not begun has nothing to restart. It dims, so the row stays put. */}
            <button
              type="button"
              aria-label="Restart the block"
              disabled={!set || ready}
              onClick={() => actions.resetBlock()}
              data-focus={focus?.index === 2 || undefined}
              className={ROUND}
            >
              <Icon name="reset" />
            </button>
          </div>
        </div>
        {/* The buddy stands on top of the list, between two tabs. What it says then runs over clear
            space, not over the buttons. */}
        {set && (
          <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.37} className="min-w-0 rounded-[10px] border border-fg/6 bg-card p-[10px] shadow-card">
            <div className="flex justify-between gap-2 px-3 pt-1.5 pb-2 text-[14px] font-bold whitespace-nowrap text-sub">
              <span className="truncate tracking-[1.4px] uppercase">{sessionLength(pomodoro.blocks)}</span>
              {hidden && <span>{hidden}</span>}
            </div>
            <ul>
              {blocks.map((block, row) => {
                const index = first + row;
                const isCurrent = index === current;
                return (
                  <li
                    key={index}
                    aria-current={isCurrent ? "step" : undefined}
                    className={`relative grid h-[48px] grid-cols-[30px_1fr_auto] items-center rounded-[6px] px-3 text-[17px] ${
                      isCurrent ? "bg-fg/8 font-bold text-acc" : "font-medium"
                    }`}
                  >
                    <span className="text-sub tabular-nums">{isCurrent && pomodoro.running ? <PlayingBars /> : index + 1}</span>
                    <span className="truncate">{blockName(block)}</span>
                    <span className="font-medium text-sub tabular-nums">{blockLength(block)}</span>
                    {/* A line under a finished block. How far the current one is stands under the big time. */}
                    {(over || index < current) && (
                      <span aria-hidden="true" className="absolute inset-x-3 bottom-[3px] h-[3px] rounded-full bg-acc" />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      <MiniPlayer
        media={media}
        onToggle={() => actions.togglePlay()}
        actions={actions}
        onOpen={open ? () => open("now") : undefined}
        away={awayLine({ pcOn, link, linkReason }, stats.pc)}
      />
    </div>
  );
}
