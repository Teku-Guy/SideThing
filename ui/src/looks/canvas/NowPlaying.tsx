import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { isLive, longClock, playedShare, sourceLine, titleSize } from "../../data/media";
import type { Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

const JUMP = "-mx-[9px] grid h-[60px] w-[54px] place-items-center text-[18px] font-bold";
const STEP = "-mx-[9px] -my-4 box-content px-[9px] py-4";

/**
 * The big title, on one line or two. Its box reaches past the letters on both sides, and is
 * pulled back by as much, so that cutting a long title never shaves a letter or the glow.
 */
const TITLE = {
  oneLine: "mt-[-16px] -mb-5 pt-6 pb-6 truncate text-[58px] leading-[1] tracking-[-2px]",
  twoLine: "mt-1 mb-0.5 line-clamp-2 break-words text-[40px] leading-[1.15] tracking-[-1px]",
  max: 13,
};

/** Now playing: the words straight on the picture, the transport at their foot, the bars under both. */
export function NowPlaying({ media, actions, focus }: { media: Media; actions: Actions; focus?: Focus }) {
  const live = isLive(media);
  const title = titleSize(media.title, TITLE);
  return (
    <div className="flex h-full flex-col justify-end px-8 leading-[normal]">
      {/* No cover to sit on here, so the buddy stands on the hillside, past where the words end. */}
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.65} className="flex items-end justify-between gap-7">
        <div className="min-w-0">
          <div className="h-[17px] truncate text-[14px] font-bold uppercase tracking-[1.8px] text-sub">
            {sourceLine(media)}
          </div>
          <h1 className={`-mx-6 px-6 font-extrabold text-shadow-title ${title.size}`}>
            {media.title}
          </h1>
          <div className="truncate text-[24px] font-medium text-fg/82">{media.artist}</div>
        </div>
        <div className="flex items-center gap-[26px] text-[30px]">
          {!live && (
            <button type="button" aria-label="Back 10 seconds" onClick={() => actions.seekBy(-10)} data-press="tint" className={JUMP}>
              −10
            </button>
          )}
          <button type="button" aria-label="Previous" onClick={() => actions.previousTrack()} data-press="tint" className={STEP}>
            <Icon name="prev" />
          </button>
          <button
            type="button"
            aria-label={media.playing ? "Pause" : "Play"}
            onClick={() => actions.togglePlay()}
            className="grid size-[68px] place-items-center rounded-full bg-fg text-[26px] text-bk active:bg-fg/70"
          >
            <Icon name={media.playing ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} data-press="tint" className={STEP}>
            <Icon name="next" />
          </button>
          {!live && (
            <button type="button" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} data-press="tint" className={JUMP}>
              +10
            </button>
          )}
        </div>
      </div>
      {/* A live stream has no end, so no bar: the words above it stay where they are. */}
      {live ? <div className="mt-[22px] h-1" /> : <ProgressBar value={playedShare(media)} label="Track position" selected={focus?.scrubbing} knob className="mt-[22px]" />}
      <div className="relative flex h-10 items-center justify-between text-[16px] font-semibold text-sub tabular-nums">
        <span>{live ? "Live" : longClock(media.positionSec)}</span>
        {/* Under the scrub zone, which leaves it alone: a tap on the volume never moves the track. */}
        <span data-not-scrub className="inline-flex h-full items-center gap-2 px-4 text-[20px]">
          <Icon name="vol" />
          <ProgressBar value={media.volume} label="Volume" className="w-[72px]" />
        </span>
        <span>{live ? "" : longClock(media.durationSec)}</span>
        {!live && <ScrubZone actions={actions} focus={focus} positionSec={media.positionSec} durationSec={media.durationSec} className="-inset-x-2 -top-[18px] bottom-0" hint="inset-y-0 left-20 flex items-center" />}
      </div>
    </div>
  );
}
