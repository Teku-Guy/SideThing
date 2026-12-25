import type { ReactNode } from "react";
import { doneWord, sessionName, summaryLine, todayLine, weekLine } from "../data/pomodoro";
import type { PomodoroTimer } from "../data/types";
import { FullNotice } from "./FullNotice";

/**
 * What the session came to, for a few seconds after Stop: "3 rounds · 1 h 15 min focused", and
 * under it what today and the last seven days add up to. Then the timer is back at its two lengths. Drawn only in the state `summary`.
 */
export function SummaryNotice({ pomodoro, onDismiss, art, says }: { pomodoro: PomodoroTimer; onDismiss: () => void; art?: ReactNode; says?: string | null }) {
  const line = summaryLine(pomodoro);
  if (!line) return null;
  const headline = doneWord(pomodoro);
  // A countdown and a stopwatch are no work, so the tally has nothing to add to them.
  const tally = pomodoro.summary?.ended ? [] : [todayLine(pomodoro), weekLine(pomodoro)].filter(Boolean);
  return (
    <FullNotice calm alarm={pomodoro.summary?.ended?.what === "timeUp"} moment="summary" label={`${headline}. ${line}`} caption={pomodoro.summary?.ended ? sessionName({ kind: pomodoro.kind, phase: "work" }) : "Pomodoro"} headline={headline} hint="Press to close" onDismiss={onDismiss} art={art} says={says}>
      {/* Beside the buddy each fact has a line of its own, clear of the rings. */}
      <div className="mt-2 text-[28px] leading-[1.25] font-semibold">{art ? line.split(" · ").map((fact) => <div key={fact}>{fact}</div>) : line}</div>
      {/* What it adds up to, when the source keeps count: today, and the seven days that end today. */}
      {tally.length > 0 && (
        <div data-tally className="mt-3 text-[19px] leading-[1.35] font-medium opacity-80">
          {tally.map((one) => (
            <div key={one}>{one}</div>
          ))}
        </div>
      )}
    </FullNotice>
  );
}
