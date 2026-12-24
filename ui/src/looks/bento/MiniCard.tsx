import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { PlayingBars } from "../../components/PlayingBars";
import { ProgressBar } from "../../components/ProgressBar";
import { hasTrack } from "../../data/media";
import { bigTime, blockName, currentIndex, hasTimer, spentShare, statusLine } from "../../data/pomodoro";
import { gpusToShow, isHot, loadShare, percent, shortGpuName, temperature } from "../../data/stats";
import type { Media, Pomodoro, Stats } from "../../data/types";
import { NO_TIMER, NOTHING_PLAYING, PC_AWAY, UNKNOWN } from "../../data/words";
import type { Actions } from "../../state/actions";

/** Every Bento card: its fill, hairline edge, corners and lift. */
export const CARD = "min-w-0 overflow-hidden rounded-look border border-fg/6 bg-card shadow-card";
/** The small title of a card: "Work", "GPU 0". */
export const LABEL = "truncate text-[14px] leading-[normal] font-bold tracking-[1.2px] uppercase";
/** The figure a small card is about. */
const FIGURE = "mt-1 flex items-baseline justify-between gap-2 text-[26px] leading-[1.1] font-extrabold tracking-[-1px] whitespace-nowrap tabular-nums";

/**
 * Whether the PC is on. The app hands every screen all of its data, `pcOn` with it, but
 * `ScreenProps` does not name it yet. Without it the PC counts as on.
 */
export const pcIsOn = (props: object): boolean => (props as { pcOn?: boolean }).pcOn !== false;

/** A little of Now playing. A tap plays or pauses. */
export function MusicCard({ media, actions }: { media: Media; actions: Pick<Actions, "togglePlay"> }) {
  const track = hasTrack(media);
  return (
    <button
      type="button"
      disabled={!track}
      aria-label={track ? `${media.playing ? "Pause" : "Play"} ${media.title}` : NOTHING_PLAYING}
      onClick={() => actions.togglePlay()}
      className={`${CARD} flex items-center gap-3 py-3 pr-4 pl-3 text-left enabled:active:bg-chip`}
    >
      {track ? (
        <CoverArt className="size-12 flex-none rounded-[10px]" />
      ) : (
        <span aria-hidden="true" className="size-12 flex-none rounded-[10px] bg-chip" />
      )}
      <span className="min-w-0 flex-1 leading-[1.3]">
        <b className={`block truncate text-[15px] font-bold ${track ? "" : "text-sub"}`}>{track ? media.title : NOTHING_PLAYING}</b>
        {track && <span className="block truncate text-[14px] text-sub">{media.artist}</span>}
      </span>
      {track &&
        (media.playing ? (
          <PlayingBars fill="ok" className="flex-none" />
        ) : (
          <Icon name="play" className="text-[18px] text-sub" />
        ))}
    </button>
  );
}

/** A little of Pomodoro: which block runs, or that it does not, the time left, and how far in it is. */
export function TimerCard({ pomodoro }: { pomodoro: Pomodoro }) {
  const timer = hasTimer(pomodoro);
  const block = pomodoro.blocks[currentIndex(pomodoro)];
  const time = bigTime(pomodoro.leftSec);
  return (
    <div className={`${CARD} px-4 py-3`}>
      <div className={`${LABEL} text-sub`}>
        {!timer || !block ? NO_TIMER : pomodoro.running ? blockName(block) : statusLine(pomodoro)}
      </div>
      <div className={`${FIGURE} ${pomodoro.running && timer ? "" : "text-sub"}`}>
        <span>
          {timer ? time.text : UNKNOWN}
          {timer && time.unit && <span className="ml-1 text-[16px]">{time.unit}</span>}
        </span>
      </div>
      <ProgressBar value={spentShare(pomodoro)} label="Block progress" fill="acc" className="mt-2" />
    </div>
  );
}

/** A little of Stats: the GPU that matters most, or the CPU on a machine without one. */
export function GpuCard({ stats }: { stats: Stats }) {
  const gpu = gpusToShow(stats, 1).shown[0];
  const name = gpu ? shortGpuName(gpu.name) : "CPU";
  const load = gpu ? gpu.load : stats.cpuLoad;
  const hot = gpu !== undefined && isHot(gpu);
  return (
    <div className={`${CARD} px-4 py-3`}>
      <div className={`${LABEL} text-sub`}>{name}</div>
      <div className={FIGURE}>
        <span>{percent(load)}</span>
        {gpu && <span className={`text-[16px] tracking-normal ${hot ? "text-warn" : "text-sub"}`}>{temperature(gpu)}</span>}
      </div>
      <ProgressBar value={loadShare(load)} label={`${name} load`} fill={hot ? "warn" : "acc"} className="mt-2" />
    </div>
  );
}

/** In place of the music and GPU cards while the PC cannot be reached: what they last said is stale. */
export function PcOffCard({ pc, className = "" }: { pc: string; className?: string }) {
  return (
    <div className={`${CARD} flex items-center gap-3 py-3 pr-4 pl-3 ${className}`}>
      <span aria-hidden="true" className="grid size-12 flex-none place-items-center rounded-[10px] bg-chip text-[24px] text-sub">
        <Icon name="pc" />
      </span>
      <span className="min-w-0 flex-1 leading-[1.3]">
        <b className="block truncate text-[16px] font-bold">{`${pc} ${PC_AWAY}`}</b>
        <span className="block truncate text-[14px] text-sub">The timer works without it</span>
      </span>
    </div>
  );
}
