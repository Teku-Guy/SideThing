import type { ReactNode } from "react";
import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { hasTrack } from "../../data/media";
import { bigTime, blockName, currentIndex, hasTimer, spentShare, statusLine } from "../../data/pomodoro";
import { gpusToShow, loadShare, percent, shortGpuName, temperature, tooWarm } from "../../data/stats";
import type { Gpu, Media, Pomodoro, Stats } from "../../data/types";
import { NO_TIMER, NOTHING_PLAYING, PC_AWAY, UNKNOWN, pcName } from "../../data/words";
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";

/** Every Bento card: its fill, hairline edge, corners and lift. */
export const CARD = "min-w-0 overflow-hidden rounded-look border border-fg/6 bg-card shadow-card";
/** The small title of a card: "Work", "GPU 0". */
export const LABEL = "truncate text-[14px] leading-[normal] font-bold tracking-[1.2px] uppercase";
/** The figure a small card is about. */
const FIGURE = "mt-1 flex items-baseline justify-between gap-2 text-[26px] leading-[1.1] font-extrabold tracking-[-1px] whitespace-nowrap tabular-nums";

/** Goes to another screen. Without it a small card only shows, and cannot be pressed. */
type Open = ScreenProps["open"];

/** A small card about another screen: a button that goes there when `onOpen` is given. */
function LinkCard({ onOpen, to, children }: { onOpen?: () => void; to: string; children: ReactNode }) {
  if (!onOpen) return <div className={`${CARD} px-4 py-3`}>{children}</div>;
  return (
    <button type="button" onClick={onOpen} className={`${CARD} flex flex-col px-4 py-3 text-left active:bg-fg/14 [&>*]:w-full`}>
      {children}
      <span className="sr-only">{`Open ${to}`}</span>
    </button>
  );
}

/**
 * A little of Now playing. The cover and the title go to that screen when `open` is given, and
 * the round button at the end plays or pauses.
 */
export function MusicCard({ media, actions, open }: { media: Media; actions: Pick<Actions, "togglePlay">; open?: Open }) {
  const track = hasTrack(media);
  const body = "flex h-full min-w-0 flex-1 items-center gap-3 py-3 pl-3 text-left";
  const words = (
    <>
      {track ? (
        <CoverArt className="size-12 flex-none rounded-[10px]" />
      ) : (
        <span aria-hidden="true" className="size-12 flex-none rounded-[10px] bg-chip" />
      )}
      <span className="min-w-0 flex-1 leading-[1.3]">
        <b className={`block truncate text-[15px] font-bold ${track ? "" : "text-sub"}`}>{track ? media.title : NOTHING_PLAYING}</b>
        {track && <span className="block truncate text-[14px] text-sub">{media.artist}</span>}
      </span>
    </>
  );
  return (
    <div className={`${CARD} flex items-center`}>
      {open ? (
        <button type="button" onClick={() => open("now")} className={`${body} rounded-look active:bg-fg/14`}>
          {words}
          <span className="sr-only">Open Now playing</span>
        </button>
      ) : (
        <div className={body}>{words}</div>
      )}
      {track && (
        <button
          type="button"
          aria-label={`${media.playing ? "Pause" : "Play"} ${media.title}`}
          onClick={() => actions.togglePlay()}
          className="mr-3 ml-2 grid size-12 flex-none place-items-center rounded-full bg-chip text-[20px] active:bg-fg/25"
        >
          <Icon name={media.playing ? "pause" : "play"} />
        </button>
      )}
    </div>
  );
}

/** A little of Pomodoro: which block runs, or that it does not, the time left, and how far in it is. */
export function TimerCard({ pomodoro, open }: { pomodoro: Pomodoro; open?: Open }) {
  const timer = hasTimer(pomodoro);
  const block = pomodoro.blocks[currentIndex(pomodoro)];
  const time = bigTime(pomodoro.leftSec);
  return (
    <LinkCard onOpen={open && (() => open("pomodoro"))} to="Pomodoro">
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
    </LinkCard>
  );
}

/**
 * The GPU for the small card: the machine's first one, so the card does not jump about. Only when
 * that one is not too warm and another is does the card show the other, under its own name.
 */
function pinnedGpu(stats: Stats): Gpu | undefined {
  // Room for all of them, so they keep the machine's order.
  const all = gpusToShow(stats, Infinity).shown;
  return all.find((gpu) => tooWarm(gpu.tempC)) ?? all[0];
}

/**
 * A little of Stats: the first GPU, or another that is too warm, or the CPU on a machine without one.
 * Only the temperature ever takes the warning colour: a GPU that is merely busy is doing its job.
 */
export function GpuCard({ stats, open }: { stats: Stats; open?: Open }) {
  const gpu = pinnedGpu(stats);
  const name = gpu ? shortGpuName(gpu.name) : "CPU";
  const load = gpu ? gpu.load : stats.cpuLoad;
  return (
    <LinkCard onOpen={open && (() => open("stats"))} to="Stats">
      <div className={`${LABEL} text-sub`}>{name}</div>
      <div className={FIGURE}>
        <span>{percent(load)}</span>
        {gpu && <span className={`text-[16px] tracking-normal ${tooWarm(gpu.tempC) ? "text-warn" : "text-sub"}`}>{temperature(gpu)}</span>}
      </div>
      <ProgressBar value={loadShare(load)} label={`${name} load`} fill="acc" className="mt-2" />
    </LinkCard>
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
        <b className="block truncate text-[16px] font-bold">{`${pcName(pc)} ${PC_AWAY}`}</b>
        <span className="block truncate text-[14px] text-sub">The timer works without it</span>
      </span>
    </div>
  );
}
