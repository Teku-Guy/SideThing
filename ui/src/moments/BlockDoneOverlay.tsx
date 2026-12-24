import { blockDone } from "../data/pomodoro";
import type { Pomodoro } from "../data/types";
import type { Actions } from "../state/actions";

/**
 * Takes over the screen when a block runs out: what ended, what is next, and two buttons.
 * This is the plain first version. Ticket 040 gives it the prototype's look.
 */
export function BlockDoneOverlay({ pomodoro, actions }: { pomodoro: Pomodoro; actions: Pick<Actions, "togglePomodoro" | "skipBlock"> }) {
  const words = blockDone(pomodoro);
  if (!words) return null;
  return (
    <div role="alertdialog" aria-label={`${words.caption}. ${words.headline}, ${words.length}`} className="absolute inset-0 z-30 bg-acc text-ink">
      <div className="absolute top-1/2 left-11 -translate-y-1/2">
        <div className="text-[15px] font-bold uppercase">{words.caption}</div>
        <div className="text-[64px] leading-none font-extrabold">{words.headline}</div>
        <div className="text-[26px] font-semibold">{words.length}</div>
        <div className="mt-7 flex gap-3">
          <button type="button" onClick={actions.togglePomodoro} className="h-16 rounded-full bg-ink px-7 text-[19px] font-bold text-acc">
            {words.start}
          </button>
          <button type="button" onClick={actions.skipBlock} className="h-16 rounded-full border-2 border-ink px-6 text-[19px] font-bold">
            Skip it
          </button>
        </div>
        <div className="mt-3 text-[15px] font-semibold">or press the dial</div>
      </div>
    </div>
  );
}
