import { timeLeft } from "../data/pomodoro";
import type { SampleData } from "../data/types";
import type { ScreenId } from "../settings";

/** The screens that have something to show in a peek. Deck does not: its tiles need a touch. */
export const PEEKABLE: readonly ScreenId[] = ["now", "pomodoro", "stats"];

/**
 * A look at another screen without leaving this one, while its top button is held.
 * This is the plain first version. Ticket 042 gives it the prototype's look.
 */
export function Peek({ screen, button, data }: { screen: ScreenId; button: number; data: SampleData }) {
  const { media, pomodoro, stats } = data;
  const block = pomodoro.blocks[pomodoro.current];
  return (
    <div role="status" aria-label={`Peek at ${screen}`} className="pointer-events-none absolute inset-0 z-20">
      <div className="absolute top-[54px] left-[230px] w-[340px] rounded-look border border-line bg-surface px-5 py-4 backdrop-blur-xl">
        {screen === "now" && (
          <>
            <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase">Now playing</div>
            <div className="truncate text-[20px] font-extrabold">{media.title}</div>
            <div className="truncate text-[15px] text-sub">{media.artist}</div>
          </>
        )}
        {screen === "pomodoro" && (
          <>
            <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase">Pomodoro</div>
            <div className="text-[40px] leading-none font-extrabold tabular-nums">{timeLeft(pomodoro.leftSec)}</div>
            <div className="text-[15px] text-sub">
              {block?.kind === "break" ? "Break" : "Work"} {pomodoro.current + 1} of {pomodoro.blocks.length}
              {pomodoro.running ? "" : ", paused"}
            </div>
          </>
        )}
        {screen === "stats" && (
          <>
            <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase">Stats · {stats.pc}</div>
            <div className="text-[16px] font-bold tabular-nums">CPU {Math.round(stats.cpuLoad)}%</div>
            {stats.gpus.map((gpu, index) => (
              <div key={gpu.name} className="text-[16px] font-bold tabular-nums">
                GPU {index} {Math.round(gpu.load)}%
              </div>
            ))}
          </>
        )}
        <div className="mt-1 text-center text-[14px] text-sub">Let go of button {button + 1} to close</div>
      </div>
    </div>
  );
}
