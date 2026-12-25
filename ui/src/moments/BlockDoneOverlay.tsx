import type { ReactNode } from "react";
import { blockDone, currentIndex } from "../data/pomodoro";
import type { Pomodoro } from "../data/types";
import type { Actions } from "../state/actions";

/** The three rings, from the inside out. */
const RINGS = ["size-[300px]", "size-[420px]", "size-[540px]"];

/**
 * Takes over the screen when a block runs out: what ended, what is next, and two buttons. The
 * filled one goes on to the next block and the other ends the session. After the last block nothing
 * comes next, so the filled one closes the screen and the other starts the session again. The line
 * under them says what a press of the dial does, which is what the filled button does.
 * A look colours it with `--st-done-bg` and `--st-done-fg`; left alone they are its accent.
 * `art` is a large buddy, about 210 px, drawn in the middle of the rings. With it the headline
 * takes two lines, so that neither the buddy nor a ring crosses the words. Without it the rings
 * sit further off the right edge and the headline has one line.
 * `says` is what the buddy says about it, in a bubble over its head. Without `art` it is not drawn.
 * How it arrives, and the rings' ripple (`data-ripple`), are in `styles/motion.css`.
 */
export function BlockDoneOverlay({
  pomodoro,
  actions,
  art,
  says,
}: {
  pomodoro: Pomodoro;
  actions: Pick<Actions, "togglePomodoro" | "stopTimer">;
  art?: ReactNode;
  says?: string | null;
}) {
  const words = blockDone(pomodoro);
  if (!words) return null;
  const next = pomodoro.blocks[currentIndex(pomodoro)]?.kind === "break" ? "the break" : "work";
  const goOn = { text: words.start, press: actions.togglePomodoro };
  const leave = { text: words.dismiss, press: actions.stopTimer };
  const [first, second] = words.over ? [leave, goOn] : [goOn, leave];
  // On one line the longer headlines are set smaller, to end before the outermost ring.
  const headline = art
    ? "max-w-[370px] text-[92px] leading-[0.98]"
    : `leading-[1.05] whitespace-nowrap ${words.headline.length > 10 ? "text-[84px]" : "text-[98px]"}`;
  return (
    <div
      data-moment
      role="alertdialog"
      aria-label={[`${words.caption}. ${words.headline}`, words.length].filter(Boolean).join(", ")}
      className="absolute inset-0 z-30 overflow-hidden bg-done-bg text-done-fg"
    >
      {/* A point the rings and the buddy are centred on. */}
      <div className={`pointer-events-none absolute top-1/2 ${art ? "left-[685px]" : "left-[860px]"}`}>
        {RINGS.map((size) => (
          <i
            key={size}
            data-ripple
            aria-hidden="true"
            className={`absolute top-0 left-0 ${size} -translate-1/2 rounded-full border-[3px] border-done-fg opacity-25`}
          />
        ))}
        {art && <div className="absolute top-0 left-0 grid size-[210px] -translate-1/2 place-items-center">{art}</div>}
        {/* No wider than the buddy, so it stays on the screen and off the headline. */}
        {art && says && (
          <div data-done-says className="absolute bottom-[108px] left-0 -translate-x-1/2">
            <i aria-hidden="true" className="absolute -bottom-1.5 left-1/2 size-4 -translate-x-1/2 rotate-45 bg-done-fg" />
            <div className="relative w-max max-w-[210px] truncate rounded-[18px] bg-done-fg px-4 py-2 text-[20px] leading-[1.2] font-bold text-done-bg">{says}</div>
          </div>
        )}
      </div>
      {/* `leading-[normal]` is the slice's inherited line-height; without it the small lines take
          the page's 1.5, the column grows 12 px and its top and bottom drift 6 px each way. */}
      <div data-done-words className="absolute top-1/2 left-11 -translate-y-1/2 leading-[normal]">
        <div className="text-[15px] font-bold tracking-[1.6px] uppercase">{words.caption}</div>
        <div className={`font-display tracking-[-4px] ${headline}`}>
          {words.headline}
        </div>
        <div className="text-[26px] font-semibold">{words.length}</div>
        <div className="mt-7 flex gap-3">
          <button type="button" onClick={first.press} className="h-16 rounded-full bg-done-fg px-[30px] text-[22px] font-bold whitespace-nowrap text-done-bg">
            {first.text}
          </button>
          <button type="button" onClick={second.press} className="h-16 rounded-full border-2 border-done-fg px-[26px] text-[22px] font-bold whitespace-nowrap">
            {second.text}
          </button>
        </div>
        <div className="mt-3.5 text-[15px] font-semibold">{`Press the dial to ${words.over ? "close" : `start ${next}`}`}</div>
      </div>
    </div>
  );
}
