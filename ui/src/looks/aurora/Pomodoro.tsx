import { Icon } from "../../components/Icon";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import type { PomodoroBlock } from "../../data/types";
import { dialCorner } from "../buddyWalk";
import type { ScreenProps } from "../registry";

/** The timer ring: its box, the radius the stroke runs on, the stroke's width, and the length of
 *  the whole circle. How far the sweep has gone comes from the data, so the component works it out. */
const RING = 308;
const RING_R = 149;
const RING_STROKE = 10;
const RING_C = 2 * Math.PI * RING_R;

/** Each line of the plan is 50 px tall: this is how many fit beside the ring before they would
 *  run past the screen. The sample plan has three. */
const MAX_LINES = 6;

/** With more lines than this the plan reaches up to the tabs, and the buddy has no room on it. */
const WALK_LINES = 4;

/** What a block is called in a line of text: "Work", "Break". */
function blockName(block: PomodoroBlock): string {
  return block.kind === "work" ? "Work" : "Break";
}

/** A block's length as this screen writes it: "50 min". An odd number reads as 0. */
function blockLength(block: PomodoroBlock): string {
  return `${Number.isFinite(block.minutes) ? Math.max(0, block.minutes) : 0} min`;
}

/**
 * Aurora's Pomodoro screen: the time left inside a ring of light on the left, the plan of the
 * session in a glass panel on the right with the controls under it. The sky behind it belongs to
 * the look's Backdrop, so nothing here draws it.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const blocks = pomodoro.blocks;
  // An index that is missing, odd or past the end falls back to the first block, and an empty
  // plan leaves no block running.
  const asked = Number.isInteger(pomodoro.current) ? pomodoro.current : 0;
  const current = blocks.length === 0 ? -1 : Math.max(0, Math.min(asked, blocks.length - 1));
  const running = current < 0 ? undefined : blocks[current];
  // The ring holds the time left, so the sweep is what has not gone by yet.
  const left = 1 - elapsedShare((running?.minutes ?? 0) * 60, pomodoro.leftSec);
  // The buddy walks over the plan as the block goes by, or round the ring if the plan is too tall.
  const onPlan = blocks.length > 0 && blocks.length <= WALK_LINES;
  // The prototype draws the colon as its own piece, so the minutes and the seconds are read
  // apart from it. One string per line, so the screen writes it as one run of text.
  const [leftMin, leftSec] = timeLeft(pomodoro.leftSec).split(":");
  // No end time known (the stand-in has none after a skip): show nothing, not a bare "Ends".
  const endsLine = pomodoro.endsAt.trim() ? `Ends ${pomodoro.endsAt.trim()}` : "";

  return (
    <div className="relative flex h-full flex-col px-7 pt-3.5">
      <div className="grid grow grid-cols-[316px_1fr] items-center gap-[34px] pb-2.5">
        <div data-buddy-spot={!onPlan || undefined} data-buddy-at={dialCorner(left)} className="relative m-auto size-[308px]">
          <svg width={RING} height={RING} className="block -rotate-90" aria-hidden="true">
            <defs>
              <linearGradient id="aurora-pomo-ring" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="var(--st-ring-sweep-a)" />
                <stop offset="1" stopColor="var(--st-ring-sweep-b)" />
              </linearGradient>
            </defs>
            <circle
              cx={RING / 2}
              cy={RING / 2}
              r={RING_R}
              fill="none"
              strokeWidth={RING_STROKE}
              style={{ stroke: "var(--st-ring-track)" }}
            />
            <circle
              cx={RING / 2}
              cy={RING / 2}
              r={RING_R}
              fill="none"
              strokeWidth={RING_STROKE}
              stroke="url(#aurora-pomo-ring)"
              strokeLinecap="round"
              strokeDasharray={`${left * RING_C} ${RING_C}`}
            />
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <div className="truncate text-[14px] font-bold tracking-[1.2px] text-faint uppercase">
              {running ? `${blockName(running)} · ${current + 1} of ${blocks.length}` : "No session"}
            </div>
            <div className="text-[82px] leading-[1.08] font-extrabold tracking-[-3px] tabular-nums">
              {/* One span holds the whole time, as the prototype marks it up, so the minutes and
                  the seconds read as one run and the colon as a piece of its own. */}
              <span role="timer" aria-label={`${leftMin} minutes ${leftSec} seconds left`}>
                {leftMin}
                <span>:</span>
                {leftSec}
              </span>
            </div>
            {/* Both of these lines are uppercase or figures, so nothing hangs below the line and
                the clip cannot cut a tail off. */}
            <div className="truncate text-[15px] font-medium text-faint">{endsLine}</div>
          </div>
        </div>

        <div className="min-w-0">
          <div
            data-buddy-spot={onPlan || undefined}
            data-buddy-at="above"
            data-buddy-shift={1 - left}
            className="rounded-[20px] border border-glass-line shadow-glass backdrop-blur-[24px]"
            style={{ backgroundImage: "var(--st-glass)" }}
          >
            <ul>
              {blocks.slice(0, MAX_LINES).map((block, index) => (
                <li
                  key={`${block.kind}-${index}`}
                  aria-current={index === current ? "step" : undefined}
                  className={`flex h-[50px] min-w-0 items-center justify-between border-t border-fg/8 px-[18px] text-[16px] first:border-t-0 ${
                    index === current ? "font-bold text-fg" : "font-medium text-fg/70"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-[10px]">
                    <i
                      aria-hidden="true"
                      className={`size-2 flex-none rounded-full ${index === current ? "bg-fg" : "bg-fg/30"}`}
                    />
                    <span className="min-w-0 truncate">{blockName(block)}</span>
                  </span>
                  <span className="flex-none whitespace-nowrap tabular-nums">{blockLength(block)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-[22px] flex items-center gap-[14px]">
            <button
              type="button"
              aria-label={pomodoro.running ? "Pause the block" : "Resume the block"}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className="grid size-[68px] flex-none place-items-center rounded-full bg-acc text-ink text-[26px] shadow-play outline-offset-3 outline-acc data-focus:outline-3"
            >
              <Icon name={pomodoro.running ? "pause" : "play"} />
            </button>
            <button
              type="button"
              aria-label="Skip to the next block"
              onClick={() => actions.skipBlock()}
              data-focus={focus?.index === 1 || undefined}
              className="grid size-[62px] flex-none place-items-center rounded-full border border-control-line bg-chip text-[22px] outline-offset-3 outline-acc data-focus:outline-3"
            >
              <Icon name="skip" />
            </button>
            <button
              type="button"
              aria-label="Restart the block"
              onClick={() => actions.resetBlock()}
              data-focus={focus?.index === 2 || undefined}
              className="grid size-[62px] flex-none place-items-center rounded-full border border-control-line bg-chip text-[22px] outline-offset-3 outline-acc data-focus:outline-3"
            >
              <Icon name="reset" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
