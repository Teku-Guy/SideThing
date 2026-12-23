import { CoverArt } from "./CoverArt";
import { Icon } from "./Icon";
import { PlayingBars } from "./PlayingBars";
import { ProgressBar } from "./ProgressBar";
import { playedShare, trackClock } from "../data/media";
import type { Media } from "../data/types";

/**
 * The thin bar Pomodoro, Stats and Deck end with: what is playing, and the play button.
 * `onToggle` is the screen's play or pause, if it has one; without it the button draws as before
 * and does nothing, so a look that has not wired its actions yet is unchanged.
 */
export function MiniPlayer({ media, onToggle }: { media: Media; onToggle?: () => void }) {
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
      {media.playing && <PlayingBars className="flex-none" />}
      <span className="mx-[6px] flex-none text-[14px] tabular-nums text-fg/70">{trackClock(media.positionSec)}</span>
      <button
        type="button"
        aria-label={media.playing ? "Pause" : "Play"}
        onClick={onToggle}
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
