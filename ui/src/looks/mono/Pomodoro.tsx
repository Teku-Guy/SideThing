import { ProgressBar } from "../../components/ProgressBar";
import type { Media, Pomodoro as PomodoroData, PomodoroBlock } from "../../data/types";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";
import { fillEnd } from "../buddyWalk";

/** What a block is called in a line of text: "Work", "Break". */
function blockName(block: PomodoroBlock): string {
  return block.kind === "work" ? "Work" : "Break";
}

/** How much room a segment's share of the row is worth. An odd length reads as 0. */
function shareOfLength(minutes: number): number {
  return Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
}

/** The most segments the 320px row has room for, so none of them turns into a dot. */
const MAX_SEGMENTS = 16;

/**
 * Mono's Pomodoro screen: the big time left, one quiet line under it, a hairline row
 * with one segment per block, and the three controls. No fills, no panels, no cover art.
 */
export function Pomodoro({ pomodoro, media: _media, actions, focus }: { pomodoro: PomodoroData; media: Media; actions: Actions; focus?: Focus }) {
  const blocks = pomodoro.blocks;
  // An index that is missing, odd or past the end falls back to the first block.
  const asked = Number.isInteger(pomodoro.current) ? pomodoro.current : 0;
  const current = Math.max(0, Math.min(asked, blocks.length - 1));
  const running = blocks[current];
  const spent = elapsedShare((running?.minutes ?? 0) * 60, pomodoro.leftSec);
  // The prototype writes the colon as a piece of its own, so the minutes and the seconds
  // are three runs of text. One span holds the whole time, as the prototype marks it up.
  const [leftMin, leftSec] = timeLeft(pomodoro.leftSec).split(":");
  // The line under the time, built from what is known: "Work · 1 of 3 · ends 3:10 PM".
  const parts = running ? [blockName(running), `${current + 1} of ${blocks.length}`] : ["No session"];
  const ends = pomodoro.endsAt.trim();
  if (ends) parts.push(`ends ${ends}`);
  const sessionLine = parts.join(" · ");
  // A row with more blocks than it has room for shows the ones around the running one:
  // about as many before it as after it, so the row never looks nearly finished when it is not.
  const start = Math.max(0, Math.min(current - Math.floor(MAX_SEGMENTS / 2), blocks.length - MAX_SEGMENTS));
  const shown = blocks.slice(start, start + MAX_SEGMENTS);
  /** How far through a block that segment stands for, 0 to 1. */
  const shareOf = (index: number) => (index < current ? 1 : index === current ? spent : 0);
  // There are words right above the row of segments, so the buddy walks just below it, on top of the
  // controls. That row is 704 px wide and the segments, 320 px of it, are in its middle.
  const filled = fillEnd({ lengths: shown.map((block) => shareOfLength(block.minutes)), current: current - start, spent, width: 320, gap: 6 });
  const walked = (192 + filled) / 704;
  const controls: { name: string; hot: boolean; onPress: () => void }[] = [
    { name: pomodoro.running ? "Pause" : "Resume", hot: true, onPress: () => actions.togglePomodoro() },
    { name: "Skip", hot: false, onPress: () => actions.skipBlock() },
    { name: "Reset", hot: false, onPress: () => actions.resetBlock() },
  ];

  return (
    <div className="flex h-full flex-col px-12">
      <div className="flex-1" />
      <div className="text-center">
        <div className="text-[196px] leading-none font-extralight tracking-[-9px] tabular-nums">
          <span role="timer" aria-label={`${Number(leftMin)} minutes ${Number(leftSec)} seconds left`}>
            {leftMin}
            <span>:</span>
            {leftSec}
          </span>
        </div>
        <div className="mt-1.5 truncate text-[14px] font-semibold tracking-[1.8px] text-sub uppercase">
          {sessionLine}
        </div>
        <div
          role="list"
          aria-label="Blocks in this session"
          className="mx-auto mt-5 flex w-[320px] gap-1.5"
        >
          {shown.map((block, offset) => {
            const index = start + offset;
            return (
              <div
                key={`${block.kind}-${index}`}
                role="listitem"
                aria-current={index === current ? "step" : undefined}
                // A block with no length still gets a sliver, so the running one is never invisible.
                style={{ flexGrow: shareOfLength(block.minutes), flexBasis: 0, minWidth: 6 }}
              >
                <ProgressBar
                  value={shareOf(index)}
                  label={`Block ${index + 1}, ${blockName(block)}`}
                  hairline
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex-1" />
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={walked} className="flex justify-center">
        {controls.map((control, index) => (
          <button
            key={control.name}
            type="button"
            onClick={control.onPress}
            data-focus={focus?.index === index || undefined}
            className={`inline-flex h-16 items-center px-[22px] rounded-full text-[17px] font-semibold -outline-offset-8 outline-acc data-focus:text-fg data-focus:outline-2 ${
              control.hot ? "text-fg" : "text-sub"
            }`}
          >
            {control.name}
          </button>
        ))}
      </div>
      <div className="h-[10px]" />
    </div>
  );
}
