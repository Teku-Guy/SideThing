import { timerHint } from "../../components/lines";
import { Icon } from "../../components/Icon";
import {
  bigTime,
  blockCaption,
  blockFill,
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
  spentShare,
  statusLine,
  STEP_MIN,
} from "../../data/pomodoro";
import { moreOf } from "../../data/words";
import { dialCorner } from "../buddyWalk";
import type { ScreenProps } from "../registry";

/** The timer ring: its box, the radius the stroke runs on, the stroke's width, and the length of
 *  the whole circle. How far the sweep has gone comes from the data, so the component works it out. */
const RING = 308;
const RING_R = 149;
const RING_STROKE = 10;
const RING_C = 2 * Math.PI * RING_R;

/** The plan has room for this many lines above the controls, with the buddy still on top of it. */
const PLAN_ROWS = 4;

/** The dial's highlight: a gap of sky and then the ring, so it reads even on the white button. */
const FOCUS = "outline-offset-4 outline-acc data-focus:outline-4";

/** A round glass control: it fills with light while a finger is on it. */
const ROUND = `grid flex-none place-items-center rounded-full border border-control-line bg-chip bg-(image:--st-control-scrim) active:bg-fg/35 disabled:opacity-40 ${FOCUS}`;

/**
 * Aurora's Pomodoro screen: the time left inside a ring of light that fills as the block goes by,
 * the plan of the session in a glass panel on the right with the controls under it. Before a
 * block has begun, the ring also holds the two buttons that set its length. The sky behind it
 * belongs to the look's Backdrop, so nothing here draws it.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const set = hasTimer(pomodoro);
  const ready = isReady(pomodoro);
  const setting = ready && focus?.setting === true;
  const hint = timerHint(focus);
  const current = currentIndex(pomodoro);
  const minutes = pomodoro.blocks?.[current]?.minutes ?? 0;
  const spent = spentShare(pomodoro);
  const paused = set && !ready && !pomodoro.running;
  const time = bigTime(pomodoro.leftSec);
  const primary = primaryLabel(pomodoro);
  const plan = blockWindow(pomodoro, PLAN_ROWS);
  const hidden = [plan.before > 0 && `${plan.before} done`, plan.after > 0 && moreOf(plan.after, "block")].filter(Boolean).join(" · ");
  // The buddy walks over the plan as the block goes by, or round the ring if the plan is too tall.
  const onPlan = set && hidden === "";

  return (
    <div className="relative flex h-full flex-col px-7 pt-3.5">
      <div className="grid grow grid-cols-[316px_1fr] items-center gap-[34px] pb-2.5">
        <div data-buddy-spot={!onPlan || undefined} data-buddy-at={dialCorner(spent)} className="relative m-auto size-[308px]">
          <svg width={RING} height={RING} className="block -rotate-90" aria-hidden="true">
            <defs>
              {/* The ring is turned a quarter back, so this runs from its top left to its bottom right: the
                  sweep starts bright at the top, and a full ring meets itself in the same colour. */}
              <linearGradient id="aurora-pomo-ring" x1="1" y1="0" x2="0" y2="1">
                <stop offset="0.25" stopColor="var(--st-ring-sweep-a)" />
                <stop offset="0.75" stopColor="var(--st-ring-sweep-b)" />
              </linearGradient>
            </defs>
            <circle
              cx={RING / 2}
              cy={RING / 2}
              r={RING_R}
              strokeWidth={RING_STROKE}
              style={{ stroke: "var(--st-ring-track)", fill: "var(--st-ring-well)" }}
            />
            {/* Left out at 0: the round ends would draw a dot. */}
            {spent > 0 && (
              <circle
                cx={RING / 2}
                cy={RING / 2}
                r={RING_R}
                fill="none"
                strokeWidth={RING_STROKE}
                stroke="url(#aurora-pomo-ring)"
                strokeLinecap="round"
                strokeDasharray={`${spent * RING_C} ${RING_C}`}
                className={paused ? "opacity-55" : undefined}
              />
            )}
          </svg>

          {set ? (
            /* Every line has its own fixed place, so nothing moves from one state to the next. */
            <div className="absolute inset-x-0 top-[89px] flex flex-col items-center text-center">
              <div className="h-5 max-w-[200px] truncate text-[15px] leading-5 font-bold tracking-[1px] text-faint uppercase">
                {blockCaption(pomodoro)}
              </div>
              <div
                className={`flex h-[88px] items-center rounded-[24px] px-3 text-[82px] leading-none font-extrabold tracking-[-3px] tabular-nums outline-acc -outline-offset-6 ${
                  setting ? "outline-3" : ""
                } ${paused ? "text-fg/60" : ""}`}
              >
                <span role="timer" aria-label={time.spoken} className="whitespace-nowrap">
                  {time.text}
                  {time.unit && <span className="ml-2 text-[34px] tracking-normal">{time.unit}</span>}
                </span>
              </div>
              <div className="h-6 max-w-[220px] truncate text-[17px] leading-6 font-semibold text-sub">
                {statusLine(pomodoro)}
              </div>
              {ready && (
                <div className="mt-1.5 flex gap-4">
                  <button
                    type="button"
                    aria-label={`${STEP_MIN} minutes less`}
                    disabled={minutes <= MIN_BLOCK_MIN}
                    onClick={() => actions.adjustBlockMinutes(-STEP_MIN)}
                    className={`${ROUND} size-[52px] text-[30px] leading-none font-semibold`}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    aria-label={`${STEP_MIN} minutes more`}
                    disabled={minutes >= MAX_BLOCK_MIN}
                    onClick={() => actions.adjustBlockMinutes(STEP_MIN)}
                    className={`${ROUND} size-[52px] text-[30px] leading-none font-semibold`}
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="absolute inset-0 grid place-content-center px-10 text-center">
              <div className="text-[28px] font-extrabold">{noTimerWords.title}</div>
              <div className="mt-1 text-[16px] font-medium text-sub">{noTimerWords.line}</div>
            </div>
          )}
          {hint && (
            <div className="absolute inset-x-0 top-full mt-2 text-center text-[15px] leading-5 font-semibold whitespace-nowrap text-sub">
              {hint}
            </div>
          )}
        </div>

        <div className="min-w-0">
          {set && (
            <div
              data-buddy-spot={onPlan || undefined}
              data-buddy-at="above"
              data-buddy-shift={spent}
              className="mb-[22px] rounded-[20px] border border-glass-line shadow-glass backdrop-blur-[24px]"
              style={{ backgroundImage: "var(--st-glass)" }}
            >
              <ul>
                {plan.blocks.map((block, row) => {
                  const index = plan.first + row;
                  const isCurrent = index === current;
                  return (
                    <li
                      key={index}
                      aria-current={isCurrent ? "step" : undefined}
                      className={`flex h-[50px] min-w-0 items-center justify-between border-t border-fg/8 px-[18px] text-[17px] first:border-t-0 ${
                        isCurrent ? "font-bold text-fg" : "font-medium text-sub"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {/* A check for a block that is over, a bright dot for this one, a dim one for the rest. */}
                        <span aria-hidden="true" className="grid w-2 flex-none place-items-center text-[16px]">
                          {!isCurrent && blockFill(pomodoro, index) >= 1 ? (
                            <Icon name="check" />
                          ) : (
                            <i className={`size-2 rounded-full ${isCurrent ? "bg-fg" : "bg-fg/40"}`} />
                          )}
                        </span>
                        <span className="min-w-0 truncate">{blockName(block)}</span>
                      </span>
                      <span className="flex-none whitespace-nowrap tabular-nums">{blockLength(block)}</span>
                    </li>
                  );
                })}
              </ul>
              {hidden && (
                <div className="border-t border-fg/8 px-[18px] py-1 text-[15px] leading-5 font-semibold text-sub">{hidden}</div>
              )}
            </div>
          )}

          <div className="flex items-center gap-[14px]">
            <button
              type="button"
              aria-label={`${primary} the block`}
              disabled={!set}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className={`grid size-[68px] flex-none place-items-center rounded-full bg-acc text-[26px] text-ink shadow-play active:opacity-75 disabled:opacity-40 ${FOCUS}`}
            >
              <Icon name={pomodoro.running ? "pause" : "play"} />
            </button>
            {set && (
              <button
                type="button"
                aria-label="Skip to the next block"
                onClick={() => actions.skipBlock()}
                data-focus={focus?.index === 1 || undefined}
                className={`${ROUND} size-[62px] text-[22px]`}
              >
                <Icon name="skip" />
              </button>
            )}
            {/* Nothing to put back before the block has begun, so it dims, but it keeps its place. */}
            {set && (
              <button
                type="button"
                aria-label="Reset the block"
                disabled={ready}
                onClick={() => actions.resetBlock()}
                data-focus={focus?.index === 2 || undefined}
                className={`${ROUND} size-[62px] text-[22px]`}
              >
                <Icon name="reset" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
