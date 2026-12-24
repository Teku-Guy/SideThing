import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { playedShare, trackClock } from "../../data/media";
import type { Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** The −10 and +10 jumps: the number centred in a 48x60 control. */
const JUMP = "-mx-1.5 grid h-[60px] w-12 place-items-center text-[15px] font-bold text-sub";
/** A transport arrow: a 28 px glyph with 16 px of hit area all round. */
const ARROW = "box-content -m-4 p-4";

/** Vinyl's Now playing: the record behind the cover, the track bar with its knob, the transport. */
export function NowPlaying({ media, actions, focus }: { media: Media; actions: Actions; focus?: Focus }) {
  const played = playedShare(media);
  return (
    <div className="flex h-full flex-col justify-center px-9 pt-2">
      <div className="grid grid-cols-[340px_1fr] items-center gap-[26px]">
        <div className="relative h-[232px]" data-buddy-spot data-buddy-at="bottom-right">
          <div
            aria-hidden="true"
            className="absolute left-[104px] top-0 size-[232px] rounded-full shadow-[0_10px_40px_black] shadow-shade/60"
            style={{ backgroundImage: "var(--st-disc)" }}
          />
          <CoverArt className="absolute left-0 top-0 size-[232px] rounded-[6px] shadow-[12px_0_30px_black] shadow-shade/50" />
        </div>
        <div className="min-w-0 leading-[normal]">
          <div className="truncate text-[14px] font-bold tracking-[1.6px] text-acc uppercase">{`${media.app} · ${media.device}`}</div>
          {/* pb keeps the descenders inside the clip, and -mb gives the height straight back. */}
          <h1 className="mt-2.5 -mb-1.5 truncate pb-2.5 text-[44px] font-extrabold leading-[1.05] tracking-[-1.3px]">
            {media.title}
          </h1>
          <div className="truncate text-[20px] font-medium text-sub">{media.artist}</div>
          <ProgressBar value={played} label="Track position" selected={focus?.scrubbing} knob fill="acc" className="mt-[26px]" />
          <div className="relative mt-[7px] flex justify-between text-[14px] font-semibold tabular-nums text-sub">
            <span>{trackClock(media.positionSec)}</span>
            <span>{trackClock(media.durationSec)}</span>
            <ScrubZone actions={actions} focus={focus} className="-inset-x-2 -top-7 -bottom-2" />
          </div>
        </div>
      </div>
      <div className="mt-[30px] flex items-center justify-between">
        <div className="flex items-center gap-7 text-[28px]">
          <button type="button" aria-label="Back 10 seconds" onClick={() => actions.seekBy(-10)} className={JUMP}>
            −10
          </button>
          <button type="button" aria-label="Previous" onClick={() => actions.previousTrack()} className={ARROW}>
            <Icon name="prev" />
          </button>
          <button
            type="button"
            aria-label={media.playing ? "Pause" : "Play"}
            onClick={() => actions.togglePlay()}
            className="grid size-16 shrink-0 place-items-center rounded-full bg-acc text-[26px] text-ink"
          >
            <Icon name={media.playing ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} className={ARROW}>
            <Icon name="next" />
          </button>
          <button type="button" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} className={JUMP}>
            +10
          </button>
        </div>
        <div className="inline-flex items-center gap-2 text-[20px] text-sub">
          <Icon name="vol" />
          <ProgressBar value={media.volume} label="Volume" fill="acc" className="w-[72px]" />
        </div>
      </div>
    </div>
  );
}
