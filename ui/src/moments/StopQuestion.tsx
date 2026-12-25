import { stopQuestion } from "../data/pomodoro";
import type { PomodoroTimer } from "../data/types";
import type { StopAnswer } from "../focus";
import type { Actions } from "../state/actions";

/** The ring of the dial's highlight lies outside the button, so it reads on either fill. */
const BUTTON = "h-16 flex-1 rounded-full text-[20px] font-bold whitespace-nowrap outline-offset-4 outline-fg data-focus:outline-4";

/**
 * Asks once whether to stop, so that a stray touch never ends an hour of work. The timer goes on
 * behind it. The dial turns between the two answers and a press takes the one that is highlighted.
 * Back, a tap beside the card, and leaving it alone all keep going (focus.ts). Token classes only, so
 * every look and both modes draw it right.
 */
export function StopQuestion({ pomodoro, answer, actions }: { pomodoro: PomodoroTimer; answer: StopAnswer; actions: Pick<Actions, "confirmStop" | "cancelStop"> }) {
  const words = stopQuestion(pomodoro);
  return (
    <div data-moment="stop" onClick={actions.cancelStop} className="absolute inset-0 z-20 grid place-items-center bg-shade/66">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={`${words.title} ${words.line}`}
        data-float
        data-overlay-box
        onClick={(event) => event.stopPropagation()}
        className="w-[440px] rounded-look border border-line px-7 pt-6 pb-7 shadow-[0_24px_60px_black] shadow-shade/55 in-[[data-mode=light]]:shadow-black/25"
      >
        <div className="text-[30px] leading-[1.2] font-extrabold tracking-[-0.5px]">{words.title}</div>
        <div className="mt-1 text-[18px] leading-[1.3] font-medium tabular-nums">{words.line}</div>
        <div className="mt-6 flex gap-4">
          <button type="button" data-focus={answer === "stop" || undefined} onClick={actions.confirmStop} className={`${BUTTON} border-2 border-fg/60`}>
            {words.stop}
          </button>
          <button type="button" data-focus={answer === "keep" || undefined} onClick={actions.cancelStop} className={`${BUTTON} bg-acc text-ink`}>
            {words.keep}
          </button>
        </div>
      </div>
    </div>
  );
}
