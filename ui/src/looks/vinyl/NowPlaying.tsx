import { CoverArt } from "../../components/CoverArt";
import { ProgressBar } from "../../components/ProgressBar";
import { TrackTimes } from "../../components/TrackTimes";
import { Transport } from "../../components/Transport";
import { VolumeFigure } from "../../components/Volume";
import { isLive, playedShare, sourceLine, titleSize } from "../../data/media";
import type { Media } from "../../data/types";
import { LIVE } from "../../data/words";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** The −10 and +10 jumps: the number centred in a 48x60 control. */
const JUMP = "-mx-1.5 grid h-[60px] w-12 place-items-center text-[15px] font-bold text-sub active:text-acc";
/** A transport arrow: a 28 px glyph with 14 px of hit area all round. */
const ARROW = "box-content -m-3.5 p-3.5 active:text-acc";

/**
 * Vinyl's Now playing: the record behind the cover, the track bar with its knob, the transport. The
 * record is out of its sleeve while a track plays and tucked in while it is paused, so the picture
 * says which it is even where nothing turns (the lite effects level).
 */
export function NowPlaying({ media, actions, focus }: { media: Media; actions: Actions; focus?: Focus }) {
  // A stream with no end has no place in it to show or to jump to.
  const live = isLive(media);
  const title = titleSize(media.title, {
    oneLine: "-mb-1.5 truncate pb-2.5 text-[44px] leading-[1.05] tracking-[-1.3px]",
    twoLine: "line-clamp-2 break-words mb-1 text-[32px] leading-[1.22] tracking-[-0.6px]",
    max: 13,
  });
  return (
    <div className="flex h-full flex-col justify-center px-9 pt-2">
      <div data-parts className="grid grid-cols-[340px_1fr] items-center gap-[26px]">
        <div className="relative h-[232px]">
          <div
            aria-hidden="true"
            data-record
            className={`absolute left-[104px] top-0 size-[232px] rounded-full ${media.playing ? "" : "-translate-x-[88px]"}`}
            style={{ backgroundImage: "var(--st-disc)", boxShadow: "var(--st-disc-shadow)" }}
          >
            <span
              data-disc-sheen
              data-playing={media.playing || undefined}
              className="absolute inset-0 rounded-full"
              style={{ backgroundImage: "var(--st-disc-sheen)" }}
            />
          </div>
          <div className="absolute left-0 top-0 rounded-[6px]" style={{ boxShadow: "var(--st-sleeve-shadow)" }}>
            <CoverArt art={media.art} className="size-[232px] rounded-[6px]" />
          </div>
        </div>
        <div className="min-w-0 leading-[normal]">
          <div className="truncate text-[14px] font-bold tracking-[1.6px] text-acc uppercase">{sourceLine(media)}</div>
          {/* pb keeps the descenders inside the clip, and -mb gives the height straight back; two lines have it in their leading. */}
          <h1 className={`mt-2.5 font-extrabold ${title.size}`}>{media.title}</h1>
          <div className="truncate text-[20px] font-medium text-sub">{media.artist}</div>
          {/* A stream says so in the room of the bar, so nothing moves when the next track has one. */}
          {live ? (
            <div className="flex h-[56px] items-end gap-2.5 text-[18px] leading-[30px] font-bold">
              <i aria-hidden="true" className={`mb-2.5 size-2.5 rounded-full ${media.playing ? "bg-acc" : "bg-sub"}`} />
              {LIVE}
            </div>
          ) : (
            <>
              <ProgressBar value={playedShare(media)} label="Track position" selected={focus?.scrubbing} knob fill="acc" className="mt-[26px]" />
              <TrackTimes media={media} actions={actions} focus={focus} className="mt-[7px] text-[16px] font-semibold text-sub" />
            </>
          )}
        </div>
      </div>
      <div className="mt-[30px] flex items-center justify-between">
        <div className="flex items-center gap-7 text-[28px]">
          <Transport media={media} actions={actions} jump={JUMP} step={ARROW} play="grid size-16 shrink-0 place-items-center rounded-full bg-acc text-[26px] text-ink active:bg-fg active:text-bk" whenLive="unseen" />
        </div>
        {/* The buddy stands in the clear stretch before the volume. */}
        <div aria-hidden="true" data-buddy-spot data-buddy-at="bottom-right" className="mr-4 flex-1 self-stretch" />
        {/* A figure and not a bar: a bar here looks like something to drag. The dial is the volume. */}
        <VolumeFigure media={media} className="inline-flex items-center gap-2 text-[22px] text-sub" figure="min-w-[44px] text-right text-[18px] font-bold tabular-nums" />
      </div>
    </div>
  );
}
