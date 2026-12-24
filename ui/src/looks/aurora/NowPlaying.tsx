import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { playedShare, trackClock } from "../../data/media";
import type { ScreenProps } from "../registry";

/** A round transport button: 62 px, the sky showing through a quiet fill. */
const ROUND = "grid size-[62px] shrink-0 place-items-center rounded-full border border-glass-line bg-chip";

/**
 * Aurora's Now playing: the cover floating in the sky, and beside it what is playing,
 * the track bar and the transport. Nothing sits on a panel: it is all straight on the sky.
 */
export function NowPlaying({ media, actions, focus }: ScreenProps) {
  const played = playedShare(media);
  return (
    <div className="flex h-full flex-col px-7 pt-3.5">
      <div className="flex-1" />
      {/* The buddy stands on top of the cover, so what it says runs over clear space, not the track. */}
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.22} className="grid grid-cols-[236px_minmax(0,1fr)] items-center gap-[30px]">
        <CoverArt className="size-[236px] rounded-[26px] shadow-art" />
        <div className="min-w-0 leading-[normal]">
          <div className="truncate text-[14px] font-bold tracking-[1.2px] text-faint uppercase">
            {`${media.app} · ${media.device}`}
          </div>
          {/* The padding is inside the clip the truncating title needs, so the tight line height
              does not cut its descenders; the negative margin takes the same 6 px back out again,
              so the lines under it stay where the slice puts them. */}
          <h1 className="-mb-0.5 mt-2 truncate pb-1.5 text-[44px] font-extrabold leading-[1.06] tracking-[-1.4px]">
            {media.title}
          </h1>
          <div className="truncate text-[20px] font-medium text-sub">{media.artist}</div>
          <ProgressBar value={played} label="Track position" selected={focus?.scrubbing} knob className="mt-[26px]" />
          <div className="relative mt-[7px] flex justify-between text-[14px] font-semibold text-fg/65 tabular-nums">
            <span className="min-w-0 truncate">{trackClock(media.positionSec)}</span>
            <span className="min-w-0 truncate">{trackClock(media.durationSec)}</span>
            <ScrubZone actions={actions} focus={focus} className="-inset-x-2 -top-7 -bottom-1" />
          </div>
          <div className="mt-[14px] flex items-center justify-between">
            <button
              type="button"
              aria-label="Back 10 seconds"
              onClick={() => actions.seekBy(-10)}
              className={`${ROUND} text-[15px] font-bold text-fg`}
            >
              −10
            </button>
            <button
              type="button"
              aria-label="Previous"
              onClick={() => actions.previousTrack()}
              className={`${ROUND} text-[22px] text-fg`}
            >
              <Icon name="prev" />
            </button>
            <button
              type="button"
              aria-label={media.playing ? "Pause" : "Play"}
              onClick={() => actions.togglePlay()}
              className="grid size-[68px] shrink-0 place-items-center rounded-full bg-acc text-[26px] text-ink shadow-play"
            >
              <Icon name={media.playing ? "pause" : "play"} />
            </button>
            <button
              type="button"
              aria-label="Next"
              onClick={() => actions.nextTrack()}
              className={`${ROUND} text-[22px] text-fg`}
            >
              <Icon name="next" />
            </button>
            <button
              type="button"
              aria-label="Forward 10 seconds"
              onClick={() => actions.seekBy(10)}
              className={`${ROUND} text-[15px] font-bold text-fg`}
            >
              +10
            </button>
          </div>
        </div>
      </div>
      <div className="flex-1" />
      <div className="h-2" />
    </div>
  );
}
