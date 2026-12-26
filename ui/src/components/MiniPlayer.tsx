import { CoverArt } from "./CoverArt";
import { Icon } from "./Icon";
import { PlayingBars } from "./PlayingBars";
import { ProgressBar } from "./ProgressBar";
import { VOLUME_STEP } from "../focus";
import type { Actions } from "../state/actions";
import { hasVolume, volumeLabel } from "./lines";
import { hasTrack, isLive, longClock, playedShare, volumeText } from "../data/media";
import type { Media } from "../data/types";
import { NOTHING_PLAYING } from "../data/words";

// 12 px in from the edges, clear of the line the running timer draws round the screen.
const BAR = "absolute inset-x-3 bottom-3 flex h-14 items-center gap-3 overflow-hidden rounded-[8px] bg-mini pr-[18px] pl-2 shadow-mini";

const STEP = "grid size-12 flex-none place-items-center text-[24px] font-semibold disabled:opacity-35";

/** The volume by touch, for the screens where the dial does something else. One tap is one step of the dial. */
function VolumeControl({ media, actions }: { media: Media; actions: Pick<Actions, "volumeBy"> }) {
  // A volume that is not known can go either way, so then both buttons work.
  const at = (end: number) => hasVolume(media) && Math.round(media.volume * 100) === end;
  return (
    <div role="group" aria-label="Volume" data-no-swipe className="flex flex-none items-center">
      <button type="button" aria-label="Volume down" disabled={at(0)} onClick={() => actions.volumeBy(-VOLUME_STEP)} data-press="tint" className={STEP}>
        −
      </button>
      {/* As wide as "100%" needs, so the buttons stay under the finger while the number changes. */}
      <span role="status" aria-label={volumeLabel(media)} className="flex w-[62px] items-center justify-center gap-1 text-[16px] font-bold tabular-nums">
        <Icon name="vol" />
        {volumeText(media)}
      </span>
      <button type="button" aria-label="Volume up" disabled={at(100)} onClick={() => actions.volumeBy(VOLUME_STEP)} data-press="tint" className={STEP}>
        +
      </button>
    </div>
  );
}

/**
 * The thin bar Pomodoro, Stats and Deck end with: what is playing, and the play button.
 * `onToggle` is the screen's play or pause. With no track, or with `away` (from `awayLine()`: why the
 * PC cannot be used), the bar keeps its place and says so in words, with nothing to press.
 * `onOpen` makes the cover and the title a button, to go to Now playing.
 * `actions` adds the volume, with a − and a + to touch. Without it there is none.
 */
export function MiniPlayer({
  media,
  onToggle,
  onOpen,
  actions,
  away = "",
}: {
  media: Media;
  onToggle?: () => void;
  onOpen?: () => void;
  actions?: Pick<Actions, "volumeBy">;
  away?: string;
}) {
  if (away || !hasTrack(media)) {
    return (
      <div role="group" aria-label="Now playing" className={BAR}>
        <div className="min-w-0 flex-1 truncate pl-2 text-[15px] font-bold text-fg/70">
          {away || NOTHING_PLAYING}
        </div>
      </div>
    );
  }
  const live = isLive(media);
  const track = (
    <>
      <CoverArt art={media.art} className="size-10 flex-none rounded-[4px]" />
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
      {actions && <VolumeControl media={media} actions={actions} />}
      <button
        type="button"
        aria-label={media.playing ? "Pause music" : "Play music"}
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
