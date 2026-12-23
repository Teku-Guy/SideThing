import { CoverArt } from "./CoverArt";
import { Icon } from "./Icon";
import { ProgressBar } from "./ProgressBar";
import { playedShare, trackClock } from "../data/media";
import type { Media } from "../data/types";

/** The thin bar Pomodoro, Stats and Deck end with: what is playing, and the play button. */
export function MiniPlayer({ media }: { media: Media }) {
  const played = playedShare(media);
  return (
    <div
      role="group"
      aria-label="Now playing"
      className="absolute inset-x-2 bottom-2 flex h-14 items-center gap-3 overflow-hidden rounded-[8px] bg-mini pr-[18px] pl-2 shadow-mini"
    >
      <CoverArt className="size-10 flex-none rounded-[4px]" />
      <div className="min-w-0 flex-1 leading-[1.25]">
        <div className="truncate text-[15px] font-bold">{media.title}</div>
        <div className="truncate text-[14px] text-fg/70">{media.artist}</div>
      </div>
      {media.playing && (
        <span aria-hidden="true" className="flex h-[14px] flex-none items-end gap-[2px]">
          <i className="h-[9px] w-[3px] rounded-[1px] bg-acc" />
          <i className="h-[9px] w-[3px] rounded-[1px] bg-acc" />
          <i className="h-[9px] w-[3px] rounded-[1px] bg-acc" />
        </span>
      )}
      <span className="mx-[6px] flex-none text-[14px] tabular-nums text-fg/70">{trackClock(media.positionSec)}</span>
      <button
        type="button"
        aria-label={media.playing ? "Pause" : "Play"}
        className="-m-3 box-content grid size-6 flex-none place-items-center p-3 text-[24px]"
      >
        <Icon name={media.playing ? "pause" : "play"} />
      </button>
      <div className="absolute inset-x-2 bottom-0">
        <ProgressBar value={played} label="Track position" className="h-[2px]" />
      </div>
    </div>
  );
}
