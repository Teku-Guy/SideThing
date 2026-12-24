import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { isLive, longClock, playedShare, sourceLine, titleSize } from "../../data/media";
import { percent } from "../../data/stats";
import { LIVE } from "../../data/words";
import type { ScreenProps } from "../registry";

/** The shared press tint (`data-press="tint"`), in Mono's round shape. */
const PRESSED = "[--st-rad:9999px] active:text-fg";
const JUMP = `-mx-1.5 grid h-[60px] min-w-12 place-items-center text-[16px] font-semibold ${PRESSED}`;
const SKIP = `-m-4 box-content p-4 ${PRESSED}`;

/**
 * Mono's Now playing: words only, in Mono's own order (app first, then device),
 * a hairline track bar, and the transport in one row along the bottom.
 */
export function NowPlaying({ media, actions, focus }: ScreenProps) {
  const live = isLive(media);
  const title = titleSize(media.title, {
    oneLine: "truncate pb-1.5 text-[54px] leading-[1.04] tracking-[-1.8px]",
    twoLine: "line-clamp-2 break-words pb-1 text-[38px] leading-[1.2] tracking-[-0.8px]",
    max: 20,
  });
  return (
    <div className="flex h-full flex-col px-12">
      {/* The buddy stands at the right end of the title, and the words stop short of it. */}
      <div className="my-auto" data-buddy-spot data-buddy-at="bottom-right">
        <div className="flex items-center justify-between gap-6 text-[14px] font-semibold text-sub">
          <span className="min-w-0 truncate tracking-[1.8px] uppercase">{sourceLine(media)}</span>
          <span className="flex flex-none items-center gap-1.5 tabular-nums" role="img" aria-label={`Volume ${percent(media.volume * 100)}`}>
            <Icon name="vol" className="text-[18px]" />
            {percent(media.volume * 100)}
          </span>
        </div>
        <h1 className={`mt-3 mr-[88px] pr-1 font-semibold ${title.size}`}>{media.title}</h1>
        <div className="mr-[88px] truncate text-[24px] text-sub">{media.artist}</div>
      </div>
      {live ? <div className="h-[2px]" /> : <ProgressBar value={playedShare(media)} label="Track position" selected={focus?.scrubbing} knob hairline />}
      <div className="relative grid h-[104px] grid-cols-[80px_1fr_80px] items-center">
        <span className="text-[16px] font-semibold tabular-nums">{live ? LIVE : longClock(media.positionSec)}</span>
        <div className="flex items-center justify-center gap-[36px] text-[30px] text-control">
          {!live && (
            <button type="button" aria-label="Back 10 seconds" data-press="tint" onClick={() => actions.seekBy(-10)} className={JUMP}>
              −10
            </button>
          )}
          <button type="button" aria-label="Previous" data-press="tint" onClick={() => actions.previousTrack()} className={SKIP}>
            <Icon name="prev" />
          </button>
          <button
            type="button"
            aria-label={media.playing ? "Pause" : "Play"}
            data-press="tint"
            onClick={() => actions.togglePlay()}
            className={`grid size-16 place-items-center text-[40px] text-fg ${PRESSED}`}
          >
            <Icon name={media.playing ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next" data-press="tint" onClick={() => actions.nextTrack()} className={SKIP}>
            <Icon name="next" />
          </button>
          {!live && (
            <button type="button" aria-label="Forward 10 seconds" data-press="tint" onClick={() => actions.seekBy(10)} className={JUMP}>
              +10
            </button>
          )}
        </div>
        {!live && (
          <>
            <span className="text-right text-[16px] font-semibold tabular-nums text-sub">{longClock(media.durationSec)}</span>
            {/* The transport is right under the bar, so the zone over the bar stops above it and each
                time has a zone of its own. */}
            <ScrubZone actions={actions} focus={focus} positionSec={media.positionSec} durationSec={media.durationSec} className="-inset-x-2 -top-9 h-12" hint="inset-x-0 -top-10 text-center" />
            <ScrubZone actions={actions} focus={focus} className="inset-y-0 left-0 w-20" hint={null} />
            <ScrubZone actions={actions} focus={focus} className="inset-y-0 right-0 w-20" hint={null} />
          </>
        )}
      </div>
    </div>
  );
}
