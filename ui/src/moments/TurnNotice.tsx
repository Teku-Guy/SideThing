import type { ReactNode } from "react";
import { bigTime, turnedWords } from "../data/pomodoro";
import type { PomodoroTimer } from "../data/types";
import { FullNotice } from "./FullNotice";

/**
 * Says that a phase has just begun by itself, for about five seconds: "Break time · 5 min". It asks
 * nothing, and holds nothing up: the timer already counts, which the time left on it shows. Drawn
 * only while `pomodoro.turned` is set; the state takes that away again (`TURN_SEC` in state/timer.ts).
 * The device has no speaker yet. When it can make a sound, this is the moment for it.
 */
export function TurnNotice({ pomodoro, onDismiss, art, says }: { pomodoro: PomodoroTimer; onDismiss: () => void; art?: ReactNode; says?: string | null }) {
  const words = turnedWords(pomodoro);
  if (!words) return null;
  const left = bigTime(pomodoro.leftSec);
  return (
    <FullNotice moment="turn" label={`${words.caption}. ${words.line}`} caption={words.caption} headline={words.headline} hint="The timer is running · press to close" onDismiss={onDismiss} art={art} says={says}>
      <div className="mt-1 text-[28px] font-semibold tabular-nums">{[words.length, `${left.text}${left.unit && ` ${left.unit}`} left`].filter(Boolean).join(" · ")}</div>
    </FullNotice>
  );
}
