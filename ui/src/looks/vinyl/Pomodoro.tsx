import { Icon } from "../../components/Icon";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import type { Media, Pomodoro as PomodoroData, PomodoroBlock } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** Rows of blocks the dial's height has room for; the rest would push past the record. */
const VISIBLE_BLOCKS = 4;

/** What a block is called in a line of text: "Work", "Break". */
function blockName(block: PomodoroBlock): string {
  return block.kind === "break" ? "Break" : "Work";
}

/** A block's length on its own line: "50 min". An odd length reads as 0. */
function blockLength(block: PomodoroBlock): string {
  const minutes = Number.isFinite(block.minutes) ? Math.max(0, Math.round(block.minutes)) : 0;
  return `${minutes} min`;
}

/**
 * Vinyl's Pomodoro screen: the time left inside a dial of ticks with the gone part
 * swept in the accent, and beside it the list of blocks over the three controls.
 */
export function Pomodoro({
  pomodoro,
  media: _media,
  actions,
  focus,
}: {
  pomodoro: PomodoroData;
  media: Media;
  actions: Actions;
  focus?: Focus;
}) {
  const blocks = pomodoro.blocks;
  // An index that is missing, odd or past the end falls back to the first block.
  const asked = Number.isInteger(pomodoro.current) ? pomodoro.current : 0;
  const current = Math.max(0, Math.min(asked, blocks.length - 1));
  const running = blocks[current];
  const spent = elapsedShare((running?.minutes ?? 0) * 60, pomodoro.leftSec);
  // The dial is a clock: the share gone is the share of the circle swept in the accent.
  const sweep = `${Math.round(spent * 360 * 100) / 100}deg`;
  const kicker = running ? `${blockName(running)} · ${current + 1} of ${blocks.length}` : "No session";
  // No end time known (the stand-in has none after a skip): show nothing, not a bare "Ends".
  const endsLine = pomodoro.endsAt.trim() ? `Ends ${pomodoro.endsAt.trim()}` : "";

  return (
    <div className="flex h-full flex-col justify-center px-9 pt-2">
      <div className="grid grid-cols-[316px_1fr] items-center gap-10">
        <div
          className="relative size-[316px] flex-none rounded-full"
          style={{ backgroundImage: "var(--st-dial-ticks)" }}
        >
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
            <div className="max-w-full truncate text-[14px] font-bold tracking-[1.6px] text-acc uppercase">
              {kicker}
            </div>
            <div
              role="timer"
              aria-label={`${timeLeft(pomodoro.leftSec)} left in the block`}
              className="max-w-full text-[84px] leading-[1.08] font-extrabold tracking-[-3px] tabular-nums"
            >
              {timeLeft(pomodoro.leftSec)}
            </div>
            {endsLine ? <div className="max-w-full truncate text-[15px] font-medium text-sub">{endsLine}</div> : null}
          </div>
        </div>
        <div className="min-w-0">
          {/* The buddy walks over the list, from its near end to its far end as the block goes by. */}
          <ul data-buddy-spot data-buddy-at="above" data-buddy-shift={spent}>
            {blocks.slice(0, VISIBLE_BLOCKS).map((block, index) => (
              <li
                key={`${block.kind}-${index}`}
                aria-current={index === current ? "step" : undefined}
                className={`flex h-12 min-w-0 items-center justify-between border-b border-rule text-[17px] ${
                  index === current ? "font-bold text-fg" : "font-medium text-sub"
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <i aria-hidden="true" className={`size-2 flex-none rounded-full ${index === current ? "bg-acc" : "bg-line"}`} />
                  <span className="min-w-0 truncate">{blockName(block)}</span>
                </span>
                <span className="tabular-nums">{blockLength(block)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-[26px] flex items-center gap-3.5">
            <button
              type="button"
              aria-label={pomodoro.running ? "Pause the block" : "Resume the block"}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className="grid size-16 flex-none place-items-center rounded-full bg-acc text-ink text-[26px] outline-offset-3 outline-acc data-focus:outline-3"
            >
              <Icon name={pomodoro.running ? "pause" : "play"} />
            </button>
            <button
              type="button"
              aria-label="Skip to the next block"
              onClick={() => actions.skipBlock()}
              data-focus={focus?.index === 1 || undefined}
              className="grid size-[62px] flex-none place-items-center rounded-full border-[1.5px] border-line text-[22px] outline-offset-3 outline-acc data-focus:outline-3"
            >
              <Icon name="skip" />
            </button>
            <button
              type="button"
              aria-label="Restart the block"
              onClick={() => actions.resetBlock()}
              data-focus={focus?.index === 2 || undefined}
              className="grid size-[62px] flex-none place-items-center rounded-full border-[1.5px] border-line text-[22px] outline-offset-3 outline-acc data-focus:outline-3"
            >
              <Icon name="reset" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
