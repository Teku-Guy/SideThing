import type { ReactNode } from "react";
import { summaryLine } from "../data/pomodoro";
import type { PomodoroTimer } from "../data/types";
import { SESSION_DONE } from "../data/words";
import { FullNotice } from "./FullNotice";

/**
 * What the session came to, for a few seconds after Stop: "3 rounds · 1 h 15 min focused". Then the
 * timer is back at its two lengths, and none of this is kept. Drawn only in the state `summary`.
 */
export function SummaryNotice({ pomodoro, onDismiss, art, says }: { pomodoro: PomodoroTimer; onDismiss: () => void; art?: ReactNode; says?: string | null }) {
  const line = summaryLine(pomodoro);
  if (!line) return null;
  return (
    <FullNotice calm moment="summary" label={`${SESSION_DONE}. ${line}`} caption="Pomodoro" headline={SESSION_DONE} hint="Press to close" onDismiss={onDismiss} art={art} says={says}>
      {/* Beside the buddy each fact has a line of its own, clear of the rings. */}
      <div className="mt-2 text-[28px] leading-[1.25] font-semibold">{art ? line.split(" · ").map((fact) => <div key={fact}>{fact}</div>) : line}</div>
    </FullNotice>
  );
}
