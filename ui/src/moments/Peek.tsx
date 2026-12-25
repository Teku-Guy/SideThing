import { hasTrack } from "../data/media";
import { bigTime, blockCaption, hasTimer, statusLine } from "../data/pomodoro";
import { busy, engineLine, loadShare, percent, ramPercent, shortGpuName } from "../data/stats";
import type { SampleData } from "../data/types";
import { NOTHING_PLAYING, pcName } from "../data/words";
import type { ScreenId } from "../settings";

/** The screens that have something to show in a peek. Deck does not: its tiles need a touch. */
export const PEEKABLE: readonly ScreenId[] = ["now", "pomodoro", "stats"];

/** Where the four top buttons sit, across the screen, so the card can hang under the held one. */
const BUTTON_CENTERS = [100, 300, 500, 700];
/** The card is 340 wide; its left edge stays between these two. */
const LEFT_MIN = 16;
const LEFT_MAX = 444;
/** How many 38 px rows fit in the card between the caption and the bottom line. */
const MAX_ROWS = 9;

/**
 * A look at another screen without leaving this one, while its top button is held.
 * A card under the held button with that screen's key facts: a caption in the accent,
 * and the bottom line saying how to close it. The screen behind is dimmed a little. Token classes only, so every look and
 * both modes draw it right.
 */
export function Peek({ screen, button, data }: { screen: ScreenId; button: number; data: SampleData }) {
  const { media, pomodoro, stats } = data;
  const time = bigTime(pomodoro.leftSec);
  const center = BUTTON_CENTERS[button] ?? 400;
  const left = Math.min(LEFT_MAX, Math.max(LEFT_MIN, center - 170));
  const loads = [
    { name: "CPU", load: stats.cpuLoad },
    { name: "RAM", load: ramPercent(stats) },
    ...stats.gpus.map((gpu, index) => ({ name: gpu.name ? shortGpuName(gpu.name) : `GPU ${index}`, load: gpu.load })),
  ].slice(0, MAX_ROWS);
  const engines = stats.engines.filter((engine) => engine.running).slice(0, Math.max(0, MAX_ROWS - loads.length));
  return (
    <div data-moment role="status" aria-label={`Peek at ${screen}`} className="pointer-events-none absolute inset-0 z-20 bg-shade/40">
      <div
        data-float
        className="absolute top-[54px] w-[340px] rounded-look border border-line px-5 pt-[14px] pb-3 shadow-[0_24px_60px_black] shadow-shade/55 in-[[data-mode=light]]:shadow-black/25"
        style={{ left }}
      >
        {screen === "now" && (
          <>
            <div className="mb-1 truncate text-[14px] font-bold uppercase tracking-[1.6px] text-acc">Now playing</div>
            <div className="truncate text-[20px] font-extrabold">{hasTrack(media) ? media.title : NOTHING_PLAYING}</div>
            <div className="truncate text-[15px] font-medium text-fg/68">{media.artist}</div>
          </>
        )}
        {screen === "pomodoro" && (
          <>
            <div className="mb-1 truncate text-[14px] font-bold uppercase tracking-[1.6px] text-acc">Pomodoro</div>
            <div className="text-[40px] leading-none font-extrabold tabular-nums">{time.text}{time.unit && <span className="ml-1 text-[24px]">{time.unit}</span>}</div>
            <div className="text-[15px] font-medium text-fg/68">
              {blockCaption(pomodoro)}
              {hasTimer(pomodoro) && !pomodoro.running && `, ${statusLine(pomodoro).toLowerCase()}`}
            </div>
          </>
        )}
        {screen === "stats" && (
          <>
            <div className="mb-1 truncate text-[14px] font-bold uppercase leading-4 tracking-[1.6px] text-acc">
              {`Stats · ${pcName(stats.pc)}`}
            </div>
            {loads.map((item, index) => (
              <div key={index} className="grid h-[38px] min-w-0 grid-cols-[84px_1fr_52px] items-center gap-3 text-[16px] font-bold">
                <span className="min-w-0 truncate">{item.name}</span>
                <span className="relative block h-1 rounded-full bg-fg/20" aria-hidden="true">
                  <span
                    className={`absolute inset-y-0 left-0 rounded-full ${busy(item.load) ? "bg-warn" : "bg-acc"}`}
                    style={{ width: `${loadShare(item.load) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">{percent(item.load)}</span>
              </div>
            ))}
            {engines.map((engine, index) => (
              <div
                key={engine.name}
                className={`flex h-[38px] min-w-0 items-center justify-between text-[16px] font-bold${
                  index === 0 ? " mt-1 border-t border-line" : ""
                }`}
              >
                <span className="min-w-0 truncate">{engine.name}</span>
                <span className="whitespace-nowrap tabular-nums">
                  {engineLine(engine)}
                </span>
              </div>
            ))}
          </>
        )}
        <div className="mt-3 text-center text-[14px] leading-none font-medium text-sub">
          {`Let go of button ${button + 1} to close`}
        </div>
      </div>
    </div>
  );
}
