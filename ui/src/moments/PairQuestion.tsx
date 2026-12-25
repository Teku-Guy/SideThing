import { pairQuestion } from "../data/words";

/** The answer that the dial has highlighted. */
export type PairChoice = "no" | "yes";

const BUTTON = "h-16 flex-1 rounded-full text-[20px] font-bold whitespace-nowrap outline-offset-4 outline-fg data-focus:outline-4";

/**
 * A PC asks to pair with this device. A yes hands that PC the device, so it is only ever a press
 * here: the dial starts on "Not now", turns between the two answers, and a press takes the one that
 * is highlighted. Back says no. Nothing else works while it is up, and it never goes by itself: the
 * core takes it away when the offer runs out. `waiting` is set once yes was pressed, and `stuck` when
 * the prompt is still there some seconds later, which is a core that cannot take a press from here.
 * Token classes only, so every look and both modes draw it right.
 */
export function PairQuestion({ pc, replaces, choice, waiting, stuck, onAnswer }: { pc: string; replaces: boolean; choice: PairChoice; waiting: boolean; stuck: boolean; onAnswer(accepted: boolean): void }) {
  const words = pairQuestion(pc, replaces);
  return (
    <div data-moment="pair" className="absolute inset-0 z-40 grid place-items-center bg-shade/66">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={`${words.title} ${words.line}`}
        data-float
        data-overlay-box
        className="w-[520px] rounded-look border border-line px-7 pt-6 pb-7 shadow-[0_24px_60px_black] shadow-shade/55 in-[[data-mode=light]]:shadow-black/25"
      >
        <div className="text-[30px] leading-[1.2] font-extrabold tracking-[-0.5px]">{words.title}</div>
        <div className="mt-1 text-[18px] leading-[1.3] font-medium">{words.line}</div>
        {(waiting || stuck) && (
          <div data-pair-note className="mt-3 text-[16px] leading-[1.3] font-medium opacity-80">
            {stuck ? words.stuck : words.waiting}
          </div>
        )}
        <div className="mt-6 flex gap-4">
          <button type="button" data-focus={choice === "no" || undefined} onClick={() => onAnswer(false)} className={`${BUTTON} border-2 border-fg/60`}>
            {words.no}
          </button>
          <button type="button" data-focus={choice === "yes" || undefined} disabled={waiting && !stuck} onClick={() => onAnswer(true)} className={`${BUTTON} bg-acc text-ink disabled:opacity-60`}>
            {words.yes}
          </button>
        </div>
      </div>
    </div>
  );
}
