import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { TrackTimes } from "../../components/TrackTimes";
import { Transport } from "../../components/Transport";
import { VolumeFigure } from "../../components/Volume";
import { isLive, playedShare, sourceLine, titleSize } from "../../data/media";
import { LIVE } from "../../data/words";
import type { ScreenProps } from "../registry";

const JUMP = "-mx-1.5 grid h-[60px] w-12 place-items-center text-[15px] font-bold text-sub";
const STEP = "box-content -m-4 p-4";

/** Now playing: the cover, what is playing where, the track bar and the transport. */
export function NowPlayingScreen({ media, actions, focus }: ScreenProps) {
  const played = playedShare(media);
  // A stream has no length: there is no place in it to draw, and nothing to jump through.
  const live = isLive(media);
  const source = sourceLine(media, "device");
  const title = titleSize(media.title, {
    oneLine: "-mb-1 truncate pb-2 text-[48px] leading-[1.04] tracking-[-1.4px]",
    // No padding under a clamped title: the tops of its third line would show in it.
    twoLine: "mb-1 line-clamp-2 text-[36px] leading-[1.15] tracking-[-0.8px] break-words",
    max: 19,
  });
  return (
    <div data-playing className="flex h-full flex-col px-7 pt-2.5">
      <div className="flex-1" />
      {/* The buddy stands on top of the cover, so what it says runs over clear space, not the track. */}
      <div className="grid grid-cols-[224px_1fr] items-center gap-7" data-breathe={media.playing || undefined} data-buddy-spot data-buddy-at="above" data-buddy-shift={0.21}>
        <CoverArt art={media.art} className="size-[224px] rounded-[8px] shadow-[var(--st-cover-shadow)]" />
        <div className="min-w-0 leading-[normal]">
          {source && (
            <span className="flex min-w-0 items-center gap-[7px] text-[15px] font-bold text-acc">
              <Icon name="pc" /> <span className="truncate">{source}</span>
            </span>
          )}
          <h1 className={`mt-2.5 font-extrabold ${title.size}`}>{media.title}</h1>
          <div className="truncate text-[21px] font-medium text-fg/72">{media.artist}</div>
          {live ? (
            // As high as the bar and its times, so the title sits where it does over a track.
            <div className="mt-[30px] flex h-[30px] items-center gap-2 text-[16px] font-bold">
              <span aria-hidden="true" className="size-2 rounded-full bg-acc" />
              {LIVE}
            </div>
          ) : (
            <>
              <ProgressBar value={played} label="Track position" selected={focus?.scrubbing} knob className="mt-[30px]" />
              <TrackTimes media={media} actions={actions} focus={focus} className="mt-[7px] text-[16px] font-semibold text-fg/70" />
            </>
          )}
        </div>
      </div>
      <div className="flex-1" />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center">
        <span />
        <div className="flex items-center gap-[30px] text-[28px]">
          <Transport media={media} actions={actions} jump={JUMP} step={STEP} play="grid size-16 place-items-center rounded-full bg-fg text-[26px] text-shade active:opacity-75" />
        </div>
        {/* The dial sets the volume, so here it is a figure to read, not a bar that asks to be touched. */}
        <VolumeFigure media={media} className="flex items-center justify-end gap-2 text-[20px] text-fg/70" figure="text-[16px] font-semibold tabular-nums" />
      </div>
      <div className="h-6" />
    </div>
  );
}
