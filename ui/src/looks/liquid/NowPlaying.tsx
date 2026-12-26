import { CoverArt } from "../../components/CoverArt";
import { ProgressBar } from "../../components/ProgressBar";
import { TrackTimes } from "../../components/TrackTimes";
import { Transport } from "../../components/Transport";
import { VolumeBar } from "../../components/Volume";
import { isLive, playedShare, sourceLine, titleSize } from "../../data/media";
import { LIVE } from "../../data/words";
import type { ScreenProps } from "../registry";

/** A control on the glass bar: the slice's 56 px round target. */
const CB = "grid size-14 place-items-center rounded-full";

/**
 * Liquid's Now playing: the cover and the track's words straight on the wallpaper, and the
 * transport and the volume each on a pane of clear glass. The wallpaper and the glass itself
 * are Backdrop.tsx and the `lg` class; nothing here may clip, transform or filter an element
 * that holds one.
 */
export function NowPlaying({ media, actions, focus }: ScreenProps) {
  const live = isLive(media);
  const title = titleSize(media.title, {
    oneLine: "truncate text-[46px] leading-[1.15] tracking-[-1.2px]",
    twoLine: "line-clamp-2 break-words text-[34px] leading-[1.18] tracking-[-0.6px]",
    max: 18,
  });
  return (
    <div className="flex h-full flex-col px-7 pt-3 [text-shadow:var(--st-text-shadow)]">
      <div className="flex-1" />
      {/* The buddy stands on top of the cover, so what it says runs over clear space, not the track. */}
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.2} className="grid grid-cols-[216px_1fr] items-center gap-7">
        <CoverArt art={media.art} className="size-[216px] rounded-[34px] shadow-art" />
        <div className="min-w-0">
          <div className="truncate text-[14px] font-bold leading-[1.2] tracking-[1.2px] text-meta uppercase">
            {sourceLine(media)}
          </div>
          <h1 className={`mt-1.5 pb-[3px] font-bold ${title.size}`}>{media.title}</h1>
          <div className="truncate text-[22px] font-medium leading-[1.2] text-sub">{media.artist}</div>
          {live ? (
            <div className="mt-[22px] text-[16px] font-bold">{LIVE}</div>
          ) : (
            <>
              <ProgressBar value={playedShare(media)} label="Track position" selected={focus?.scrubbing} knob="big" thick className="mt-[26px]" />
              <TrackTimes media={media} actions={actions} focus={focus} className="mt-[7px] text-[16px] font-semibold leading-[1.2] text-clock" time="whitespace-nowrap" />
            </>
          )}
        </div>
      </div>
      <div className="flex-1" />
      <div className="flex items-center justify-center gap-3">
        <div className="lg inline-flex h-[72px] items-center gap-2 rounded-full px-2">
          <Transport media={media} actions={actions} jump={`${CB} text-[15px] font-bold`} step={`${CB} text-[26px]`} play="lg-main grid size-14 place-items-center rounded-full bg-acc text-[26px] text-ink [box-shadow:var(--st-lift)]" />
        </div>
        <div className="lg inline-flex h-[72px] items-center gap-2.5 rounded-full px-[22px] text-[22px]">
          <VolumeBar media={media} bar="w-[84px]" unknown="text-[20px] font-bold" thick />
        </div>
      </div>
      <div className="h-[18px]" />
    </div>
  );
}
