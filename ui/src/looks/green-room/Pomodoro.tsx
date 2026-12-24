import { Icon } from "../../components/Icon";
import { MiniPlayer } from "../../components/MiniPlayer";
import { PlayingBars } from "../../components/PlayingBars";
import { ProgressBar } from "../../components/ProgressBar";
import { trackClock } from "../../data/media";
import type { Media, Pomodoro, PomodoroBlock } from "../../data/types";
import { elapsedShare, sessionLength, timeLeft } from "../../data/pomodoro";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** What a block is called in a line of text: "Work", "Break". */
function blockName(block: PomodoroBlock): string {
  return block.kind === "work" ? "Work" : "Break";
}

/** The screen's own name for the running block, in the line above the time. */
function sessionName(block: PomodoroBlock | undefined): string {
  return block?.kind === "break" ? "Break" : "Focus session";
}

/** The Pomodoro screen: the time left, the controls, and the list of blocks. */
export function PomodoroScreen({
  pomodoro,
  media,
  actions,
  focus,
}: {
  pomodoro: Pomodoro;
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
  // The prototype draws the colon as its own piece, so the minutes and the seconds are read
  // apart from it. One string per line, so the screen writes it as one run of text.
  const [leftMin, leftSec] = timeLeft(pomodoro.leftSec).split(":");
  const sessionLine = running ? `${sessionName(running)} · block ${current + 1} of ${blocks.length}` : "No session";
  // No end time known (the stand-in has none after a skip): show nothing, not a bare "Ends".
  const endsLine = pomodoro.endsAt.trim() ? `Ends ${pomodoro.endsAt.trim()}` : "";
  const cardLine = `Session · ${sessionLength(blocks)}`;

  return (
    <div className="relative h-full px-7 pt-2.5">
      <div className="grid h-[356px] grid-cols-[1fr_296px] items-center gap-7">
        <div className="min-w-0">
          {/* The time sits right on top of the bar, so the buddy walks along the top of this line
              instead: it is as wide as the bar, so the buddy is always level with the fill's end. */}
          <div
            data-buddy-spot
            data-buddy-at="above"
            data-buddy-shift={spent}
            className="truncate text-[14px] font-bold tracking-[1.4px] text-sub uppercase"
          >
            {sessionLine}
          </div>
          <div className="-ml-[5px] text-[132px] leading-[1.04] font-extrabold tracking-[-5.5px] tabular-nums">
            {/* One span holds the whole time, as the prototype marks it up, so the minutes and
                the seconds read as one run and the colon as a piece of its own. */}
            <span role="timer" aria-label={`${leftMin} minutes ${leftSec} seconds left`}>
              {leftMin}
              <span>:</span>
              {leftSec}
            </span>
          </div>
          <ProgressBar value={spent} label="Block progress" fill="acc" className="mt-2 mb-[22px]" />
          <div className="flex items-center gap-[26px] text-[26px]">
            <button
              type="button"
              aria-label={pomodoro.running ? "Pause the block" : "Resume the block"}
              onClick={() => actions.togglePomodoro()}
              data-focus={focus?.index === 0 || undefined}
              className="grid size-16 flex-none place-items-center rounded-full bg-acc text-ink outline-offset-3 outline-acc data-focus:outline-3"
            >
              <Icon name={pomodoro.running ? "pause" : "play"} />
            </button>
            <button
              type="button"
              aria-label="Skip to the next block"
              onClick={() => actions.skipBlock()}
              data-focus={focus?.index === 1 || undefined}
              className="-m-4 box-content grid size-[26px] flex-none place-items-center p-4 rounded-full -outline-offset-6 outline-acc data-focus:outline-3"
            >
              <Icon name="skip" />
            </button>
            <button
              type="button"
              aria-label="Restart the block"
              onClick={() => actions.resetBlock()}
              data-focus={focus?.index === 2 || undefined}
              className="-m-4 box-content grid size-[26px] flex-none place-items-center p-4 rounded-full -outline-offset-6 outline-acc data-focus:outline-3"
            >
              <Icon name="reset" />
            </button>
            <span className="grow" />
            <span className="truncate text-[15px] font-medium text-sub">{endsLine}</span>
          </div>
        </div>
        <div className="min-w-0 rounded-[10px] border border-fg/6 bg-card p-[10px] shadow-card">
          <div className="px-3 pt-1.5 pb-2 text-[14px] font-bold tracking-[1.4px] text-sub uppercase">
            {cardLine}
          </div>
          <ul>
            {blocks.map((block, index) => (
              <li
                key={`${block.kind}-${index}`}
                aria-current={index === current ? "step" : undefined}
                className={`grid h-[46px] grid-cols-[30px_1fr_auto] items-center rounded-[6px] px-3 text-[16px] ${
                  index === current ? "bg-fg/8 font-bold text-acc" : "font-medium"
                }`}
              >
                <span className="text-sub tabular-nums">
                  {index === current && pomodoro.running ? <PlayingBars /> : index + 1}
                </span>
                <span className="truncate">{blockName(block)}</span>
                <span className="font-medium text-sub tabular-nums">
                  {trackClock(block.minutes * 60)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <MiniPlayer media={media} onToggle={() => actions.togglePlay()} />
    </div>
  );
}
