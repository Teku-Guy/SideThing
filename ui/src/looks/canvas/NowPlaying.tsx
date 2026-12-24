import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { playedShare, trackClock } from "../../data/media";
import type { Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

const JUMP = "-mx-1.5 grid h-[60px] w-12 place-items-center text-[15px] font-bold text-fg/70";

/** Now playing: the words straight on the picture, the transport at their foot, the bars under both. */
export function NowPlaying({ media, actions, focus }: { media: Media; actions: Actions; focus?: Focus }) {
  const played = playedShare(media);
  return (
    <div className="flex h-full flex-col justify-end px-8 leading-[normal]">
      {/* No cover to sit on here, so the buddy stands on the hillside, past where the words end. */}
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.65} className="flex items-end justify-between">
        <div className="min-w-0">
          <div className="truncate text-[14px] font-bold uppercase tracking-[1.8px] text-sub">
            {`${media.app} · ${media.device}`}
          </div>
          <h1 className="mt-2 -mb-1.5 truncate pb-2.5 text-[58px] font-extrabold leading-[1] tracking-[-2px] text-shadow-title">
            {media.title}
          </h1>
          <div className="truncate text-[24px] font-medium text-fg/82">{media.artist}</div>
        </div>
        <div className="flex items-center gap-[26px] text-[30px]">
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
            className="grid size-[68px] place-items-center rounded-full bg-fg text-[26px] text-bk"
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
      </div>
      <ProgressBar value={played} label="Track position" selected={focus?.scrubbing} knob className="mt-[22px]" />
      <div className="relative flex h-10 items-center justify-between text-[15px] font-semibold text-sub tabular-nums">
        <span>{trackClock(media.positionSec)}</span>
        <span className="inline-flex items-center gap-2 text-[20px]">
          <Icon name="vol" />
          <ProgressBar value={media.volume} label="Volume" className="w-[72px]" />
        </span>
        <span>{trackClock(media.durationSec)}</span>
        <ScrubZone actions={actions} focus={focus} className="-inset-x-2 -top-6 bottom-0" hint="inset-y-0 left-14 flex items-center" />
      </div>
    </div>
  );
}
