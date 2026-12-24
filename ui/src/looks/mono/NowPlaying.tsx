import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { playedShare, trackClock } from "../../data/media";
import type { Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

const JUMP = "-mx-1.5 grid h-[60px] min-w-12 place-items-center text-[15px] font-semibold text-sub";

/**
 * Mono's Now playing: words only, in Mono's own order (app first, then device),
 * a hairline track bar, and the transport in one row along the bottom.
 */
export function NowPlaying({ media, actions, focus }: { media: Media; actions: Actions; focus?: Focus }) {
  return (
    <div className="flex h-full flex-col px-12">
      <div className="flex-1" />
      <div className="truncate text-[14px] font-semibold uppercase tracking-[1.8px] text-sub">{`${media.app} · ${media.device}`}</div>
      <h1 className="mt-3 truncate pb-1.5 text-[54px] font-semibold leading-[1.04] tracking-[-1.8px]">{media.title}</h1>
      <div className="truncate text-[24px] text-sub">{media.artist}</div>
      <div className="flex-1" />
      <ProgressBar value={playedShare(media)} label="Track position" selected={focus?.scrubbing} knob hairline />
      {/* The buddy stands on the track bar, near its end: this row's top edge is the bar. */}
      <div className="relative grid h-[104px] grid-cols-[80px_1fr_80px] items-center" data-buddy-spot data-buddy-at="above" data-buddy-shift={0.95}>
        <span className="text-[15px] font-semibold tabular-nums">{trackClock(media.positionSec)}</span>
        <div className="flex items-center justify-center gap-[36px] text-[30px] text-control">
          <button type="button" aria-label="Back 10 seconds" onClick={() => actions.seekBy(-10)} className={JUMP}>
            −10
          </button>
          <button type="button" aria-label="Previous" onClick={() => actions.previousTrack()} className="box-content -m-4 p-4">
            <Icon name="prev" />
          </button>
          <button
            type="button"
            aria-label={media.playing ? "Pause" : "Play"}
            onClick={() => actions.togglePlay()}
            className="grid size-16 place-items-center text-[40px] text-fg"
          >
            <Icon name={media.playing ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} className="box-content -m-4 p-4">
            <Icon name="next" />
          </button>
          <button type="button" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} className={JUMP}>
            +10
          </button>
        </div>
        <span className="text-right text-[15px] font-semibold tabular-nums text-sub">{trackClock(media.durationSec)}</span>
        {/* The transport is right under the bar, so the zone over the bar stops above it and each
            time has a zone of its own. */}
        <ScrubZone actions={actions} focus={focus} className="-inset-x-2 -top-8 h-[52px]" hint="inset-x-0 -top-10 text-center" />
        <ScrubZone actions={actions} focus={focus} className="inset-y-0 left-0 w-20" hint={null} />
        <ScrubZone actions={actions} focus={focus} className="inset-y-0 right-0 w-20" hint={null} />
      </div>
    </div>
  );
}
