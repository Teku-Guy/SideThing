import { CoverArt } from "./CoverArt";
import { Icon } from "./Icon";
import { PlayingBars } from "./PlayingBars";
import { ProgressBar } from "./ProgressBar";
import { hasTrack, isLive, longClock, playedShare } from "../data/media";
import type { Media } from "../data/types";
import { NOTHING_PLAYING, PC_AWAY } from "../data/words";

const BAR = "absolute inset-x-2 bottom-2 flex h-14 items-center gap-3 overflow-hidden rounded-[8px] bg-mini pr-[18px] pl-2 shadow-mini";

/**
 * The thin bar Pomodoro, Stats and Deck end with: what is playing, and the play button.
 * `onToggle` is the screen's play or pause. With no track, or with `pcOn` false, the bar keeps its
 * place and says so in words, with nothing to press. `pc` is the PC's name for those words.
 * `onOpen` makes the cover and the title a button, to go to Now playing.
 */
export function MiniPlayer({
  media,
  onToggle,
  onOpen,
  pcOn = true,
  pc,
}: {
  media: Media;
  onToggle?: () => void;
  onOpen?: () => void;
  pcOn?: boolean;
  pc?: string;
}) {
  if (!pcOn || !hasTrack(media)) {
    return (
      <div role="group" aria-label="Now playing" className={BAR}>
        <div className="min-w-0 flex-1 truncate pl-2 text-[15px] font-bold text-fg/70">
          {pcOn ? NOTHING_PLAYING : `${pc?.trim() || "The PC"} ${PC_AWAY}`}
        </div>
      </div>
    );
  }
  const live = isLive(media);
  const track = (
    <>
      <CoverArt className="size-10 flex-none rounded-[4px]" />
      <span className="block min-w-0 flex-1 leading-[1.25]">
        <span className="block truncate text-[15px] font-bold">{media.title}</span>
        <span className="block truncate text-[14px] text-fg/70">{media.artist}</span>
      </span>
    </>
  );
  return (
    <div role="group" aria-label="Now playing" className={BAR}>
      {onOpen ? (
        <button type="button" onClick={onOpen} className="flex h-full min-w-0 flex-1 items-center gap-3 text-left">
          {track}
          <span className="sr-only">Open Now playing</span>
        </button>
      ) : (
        track
      )}
      {media.playing && <PlayingBars className="flex-none" />}
      {!live && <span className="mx-[6px] flex-none text-[14px] tabular-nums text-fg/70">{longClock(media.positionSec)}</span>}
      <button
        type="button"
        aria-label={media.playing ? "Pause" : "Play"}
        onClick={onToggle}
        data-press="tint"
        className="-m-3 box-content grid size-6 flex-none place-items-center p-3 text-[24px]"
      >
        <Icon name={media.playing ? "pause" : "play"} />
      </button>
      {!live && (
        <div className="pointer-events-none absolute inset-x-2 bottom-0">
          <ProgressBar value={playedShare(media)} label="Track position" className="h-[2px]" />
        </div>
      )}
    </div>
  );
}
