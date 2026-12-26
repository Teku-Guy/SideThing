import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { isLive, longClock, playedShare, sourceLine, titleSize } from "../../data/media";
import { LIVE } from "../../data/words";
import type { ScreenProps } from "../registry";

/** A round transport button: 62 px, the sky showing through a quiet fill. */
const ROUND = "grid size-[62px] shrink-0 place-items-center rounded-full border border-control-line bg-chip bg-(image:--st-control-scrim) active:bg-fg/35";

/**
 * Aurora's Now playing: the cover floating in the sky, and beside it what is playing,
 * the track bar and the transport. Nothing sits on a panel: it is all straight on the sky.
 */
export function NowPlaying({ media, actions, focus }: ScreenProps) {
  const played = playedShare(media);
  const live = isLive(media);
  // The one-line padding is inside the clip, so the tight line height does not cut a descender; the
  // negative margin takes it back out again. Two lines get height instead: padding there would show
  // the top of a third.
  const title = titleSize(media.title, {
    oneLine: "-mb-0.5 truncate pb-1.5 text-[44px] leading-[1.06] tracking-[-1.4px]",
    twoLine: "line-clamp-2 break-words mb-1 text-[34px] leading-[1.2] tracking-[-0.8px]",
    max: 17,
  });
  return (
    <div className="flex h-full flex-col px-7 pt-3.5">
      <div className="flex-1" />
      <div className="grid grid-cols-[236px_minmax(0,1fr)] items-center gap-[30px]">
        {/* The buddy stands on the cover itself: the row is taller than the cover when a title takes two lines. */}
        <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.69}>
          <CoverArt art={media.art} className="size-[236px] rounded-[26px] shadow-art" />
        </div>
        <div className="relative isolate min-w-0 leading-[normal]">
          {/* A soft shade of the sky's own dark (or pale) under the words, so the lights can be bright. */}
          <i aria-hidden="true" className="absolute -inset-x-16 -inset-y-14 -z-10" style={{ backgroundImage: "var(--st-words-scrim)" }} />
          <div className="truncate text-[14px] font-bold tracking-[1.2px] text-faint uppercase">
            {sourceLine(media)}
          </div>
          <h1 className={`mt-2 pr-1 font-extrabold ${title.size}`}>
            {media.title}
          </h1>
          <div className="truncate text-[20px] font-medium text-sub">{media.artist}</div>
          {/* A live stream has no length, so there is nothing to draw or to move through: it says so instead. */}
          {live ? (
            <div className="mt-[22px] flex items-center gap-2.5 text-[17px] leading-6 font-bold">
              <i aria-hidden="true" className="size-2.5 rounded-full bg-bad" />
              {LIVE}
            </div>
          ) : (
            <>
              <ProgressBar value={played} label="Track position" selected={focus?.scrubbing} knob className="mt-[26px]" />
              <div className="relative mt-[7px] flex justify-between text-[16px] leading-5 font-semibold text-sub tabular-nums">
                <span className="min-w-0 truncate">{longClock(media.positionSec)}</span>
                <span className="min-w-0 truncate">{longClock(media.durationSec)}</span>
                <ScrubZone actions={actions} focus={focus} positionSec={media.positionSec} durationSec={media.durationSec} className="-inset-x-2 -top-7 -bottom-1" />
              </div>
            </>
          )}
          <div className={`flex items-center ${live ? "mt-[22px] gap-6" : "mt-[14px] justify-between"}`}>
            {!live && (
              <button
                type="button"
                aria-label="Back 10 seconds"
                onClick={() => actions.seekBy(-10)}
                className={`${ROUND} text-[15px] font-bold text-fg`}
              >
                −10
              </button>
            )}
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
              className="grid size-[68px] shrink-0 place-items-center rounded-full bg-acc text-[26px] text-ink shadow-play active:opacity-75"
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
            {!live && (
              <button
                type="button"
                aria-label="Forward 10 seconds"
                onClick={() => actions.seekBy(10)}
                className={`${ROUND} text-[15px] font-bold text-fg`}
              >
                +10
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="flex-1" />
      <div className="h-2" />
    </div>
  );
}
