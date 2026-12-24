import { blockDone } from "../data/pomodoro";
import type { Pomodoro } from "../data/types";
import type { Actions } from "../state/actions";

/**
 * Takes over the screen when a block runs out: what ended, what is next, and two buttons.
 * The whole screen turns to the accent with ink text, three faint rings held at the right edge
 * behind the words, and the block's words in a column at the left. Token classes only, so every
 * look and both modes draw it right. The rings are still for now: a later ticket makes them
 * ripple outward, one after another, and each one already carries `data-ripple` for it.
 */
export function BlockDoneOverlay({ pomodoro, actions }: { pomodoro: Pomodoro; actions: Pick<Actions, "togglePomodoro" | "skipBlock"> }) {
  const words = blockDone(pomodoro);
  if (!words) return null;
  return (
    <div role="alertdialog" aria-label={`${words.caption}. ${words.headline}, ${words.length}`} className="absolute inset-0 z-30 overflow-hidden bg-acc text-ink">
      {/* Three rings, all in the same place, 40 px past the right edge and centred top to bottom. */}
      {[0, 1, 2].map((ring) => (
        <i key={ring} data-ripple aria-hidden="true" className="absolute top-1/2 -right-10 size-[420px] -translate-y-1/2 rounded-full border-[3px] border-ink opacity-25" />
      ))}
      {/* `leading-[normal]` is the slice's inherited line-height; without it the small lines take
          the page's 1.5, the column grows 12 px and its top and bottom drift 6 px each way. */}
      <div className="absolute top-1/2 left-11 -translate-y-1/2 leading-[normal]">
        <div className="text-[15px] font-bold tracking-[1.6px] uppercase opacity-70">{words.caption}</div>
        <div className="text-[98px] leading-[1.05] font-extrabold tracking-[-4px]">{words.headline}</div>
        <div className="text-[26px] font-semibold opacity-80">{words.length}</div>
        <div className="mt-7 flex gap-3">
          <button type="button" onClick={actions.togglePomodoro} className="h-16 rounded-full bg-ink px-[30px] text-[19px] font-bold text-acc">
            {words.start}
          </button>
          <button type="button" onClick={actions.skipBlock} className="h-16 rounded-full border-2 border-ink px-[26px] text-[19px] font-bold">
            Skip it
          </button>
        </div>
        <div className="mt-3.5 text-[15px] font-semibold opacity-65">or press the dial</div>
      </div>
    </div>
  );
}
