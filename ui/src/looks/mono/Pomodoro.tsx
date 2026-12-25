import { awayLine, timerHint } from "../../components/lines";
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
  statusLine,
  STEP_MIN,
} from "../../data/pomodoro";
import type { Pomodoro as PomodoroData } from "../../data/types";
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";

/** The most segments the row has room for with each one's length written under it. */
const SEGMENTS = 6;

/** Minus or plus, beside the time while the length can be set. */
function StepButton({ more, disabled, onPress }: { more: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-label={`${STEP_MIN} minutes ${more ? "more" : "less"}`}
      disabled={disabled}
      data-press="tint"
      onClick={onPress}
      className={`absolute top-1/2 grid size-16 -translate-y-1/2 place-items-center text-[44px] leading-none font-light text-control [--st-rad:9999px] active:text-fg disabled:text-faint ${
        more ? "-right-4" : "-left-4"
      }`}
    >
      {more ? "+" : "−"}
    </button>
  );
}

/** The big time. While the dial sets the length, it stands between two brackets. `hint` is the quiet line over it. */
function BigTime({ pomodoro, actions, setting, hint }: { pomodoro: PomodoroData; actions: Actions; setting: boolean; hint: string }) {
  const ready = isReady(pomodoro);
  const { text, unit, spoken } = bigTime(pomodoro.leftSec);
  const minutes = blockMinutes(pomodoro.blocks[currentIndex(pomodoro)] ?? { minutes: 0 });
  return (
    <div className="relative">
      {hint && <div className="absolute inset-x-0 -top-3 text-[16px] font-medium text-control">{hint}</div>}
      <div
        className={`relative inline-block px-6 text-[196px] leading-none font-extralight tracking-[-4px] tabular-nums ${
          pomodoro.running || ready ? "" : "text-sub"
        }`}
      >
        {setting && (
          <>
            <span aria-hidden="true" className="absolute top-7 bottom-3 left-0 w-3.5 border-y-2 border-l-2 border-acc" />
            <span aria-hidden="true" className="absolute top-7 right-0 bottom-3 w-3.5 border-y-2 border-r-2 border-acc" />
          </>
        )}
        <span role="timer" aria-label={spoken}>
          {text}
          {unit && <span className="ml-3 text-[56px] tracking-normal text-sub">{unit}</span>}
        </span>
      </div>
      {ready && (
        <>
          <StepButton more={false} disabled={minutes <= MIN_BLOCK_MIN} onPress={() => actions.adjustBlockMinutes(-STEP_MIN)} />
          <StepButton more disabled={minutes >= MAX_BLOCK_MIN} onPress={() => actions.adjustBlockMinutes(STEP_MIN)} />
        </>
      )}
    </div>
  );
}

/** A hairline for each block, with its length under it, and how many more there are on either side. */
function Blocks({ pomodoro }: { pomodoro: PomodoroData }) {
  const { blocks, first, before, after } = blockWindow(pomodoro, SEGMENTS);
  const current = currentIndex(pomodoro);
  return (
    <div className="relative mx-auto mt-5 w-[440px]">
      {before > 0 && <span className="absolute top-2 right-full mr-3 text-[14px] text-sub">+{before}</span>}
      <div role="list" aria-label="Blocks in this session" className="flex gap-1.5">
        {blocks.map((block, row) => {
          const index = first + row;
          return (
            <div
              key={index}
              role="listitem"
              aria-current={index === current ? "step" : undefined}
              // Wide enough for its length in words, however short the block is.
              style={{ flexGrow: blockMinutes(block) || 1, flexBasis: 0, minWidth: 56 }}
            >
              <ProgressBar value={blockFill(pomodoro, index)} label={`Block ${index + 1}, ${blockName(block)}`} hairline />
              <div className={`mt-2 text-[14px] leading-5 whitespace-nowrap ${index === current ? "font-bold text-fg" : "font-medium text-sub"}`}>
                {blockLength(block)}
              </div>
            </div>
          );
        })}
      </div>
      {after > 0 && <span className="absolute top-2 left-full ml-3 text-[14px] text-sub">+{after}</span>}
    </div>
  );
}

/**
 * Mono's Pomodoro screen: the big time left, one quiet line under it, a hairline row
 * with one segment per block, and the three controls. No fills, no panels, no cover art.
 */
export function Pomodoro({ pomodoro, stats, actions, focus, pcOn, link, linkReason }: ScreenProps) {
  const away = awayLine({ pcOn, link, linkReason }, stats.pc);
  const timer = hasTimer(pomodoro);
  const controls = [
    { name: primaryLabel(pomodoro), primary: true, off: !timer, onPress: () => actions.togglePomodoro() },
    { name: "Skip", primary: false, off: !timer, onPress: () => actions.skipBlock() },
    // A block that has not begun has nothing to put back. It keeps its place, so nothing shifts.
    { name: "Reset", primary: false, off: !timer || isReady(pomodoro), onPress: () => actions.resetBlock() },
  ];

  return (
    <div className="relative flex h-full flex-col px-12 pb-[10px]">
      {/* The timer runs on without the PC, so this is a quiet line and moves nothing. */}
      {away && <div className="absolute inset-x-12 top-2 truncate text-center text-[14px] text-sub">{away}</div>}
      <div className="my-auto text-center">
        {timer ? (
          <>
            <BigTime pomodoro={pomodoro} actions={actions} setting={focus?.setting === true} hint={timerHint(focus)} />
            <div className="mt-1.5 h-[21px] truncate text-[14px] leading-[21px] font-semibold tracking-[1.8px] text-sub uppercase">
              {`${blockCaption(pomodoro)} · ${statusLine(pomodoro)}`}
            </div>
            <Blocks pomodoro={pomodoro} />
          </>
        ) : (
          <>
            <div className="text-[64px] leading-[1.2] font-extralight tracking-[-1px]">{noTimerWords.title}</div>
            <div className="mt-2 text-[18px] text-sub">{noTimerWords.line}</div>
          </>
        )}
      </div>
      {/* The buddy stands in the corner beside the controls, clear of the row of blocks. */}
      <div data-buddy-spot data-buddy-at="bottom-right" className="flex justify-center gap-3">
        {controls.map((control, index) => (
          <button
            key={index}
            type="button"
            disabled={control.off}
            data-press="tint"
            onClick={control.onPress}
            data-focus={focus?.index === index || undefined}
            className={`h-16 rounded-full px-6 text-[17px] -outline-offset-6 outline-acc [--st-rad:9999px] active:text-fg disabled:text-faint data-focus:text-fg data-focus:outline-2 ${
              control.primary ? "font-bold text-fg" : "font-medium text-soft"
            }`}
          >
            {control.name}
          </button>
        ))}
      </div>
    </div>
  );
}
