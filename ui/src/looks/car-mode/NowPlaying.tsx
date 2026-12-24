import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { playedShare, trackClock } from "../../data/media";
import type { ScreenProps } from "../registry";

/** A −10 or +10 jump: a 48x60 target with the number centred in it. */
const JUMP = "-mx-1.5 grid h-[60px] w-12 place-items-center text-[15px] font-bold text-sub";

/** Car Mode's Now playing: the cover on the right, very large type, and the transport below. */
export function NowPlaying({ media, actions, focus }: ScreenProps) {
  return (
    <div className="flex h-full flex-col px-9 pt-3.5">
      <div className="flex-1" />
      {/* This corner of the row is the cover's own corner: the buddy sits on the art. */}
      <div data-buddy-spot data-buddy-at="bottom-right" className="grid grid-cols-[1fr_236px] items-center gap-7">
        <div className="min-w-0 leading-[normal]">
          <div className="truncate text-[15px] font-bold tracking-[2px] text-acc uppercase">{`${media.app} · ${media.device}`}</div>
          <h1 className="mb-[2px] mt-3 truncate pb-1.5 text-[62px] font-extrabold leading-[1] tracking-[-2.2px]">
            {media.title}
          </h1>
          <div className="truncate text-[27px] font-medium text-sub">{media.artist}</div>
          <div className="mt-[34px] flex items-center gap-[30px] text-[34px]">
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
              className="grid size-[70px] place-items-center rounded-full bg-acc text-[28px] text-ink"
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
        <CoverArt className="size-[236px] rounded-xl shadow-art" />
      </div>
      <div className="flex-1" />
      <div className="relative -mx-2 mb-3 flex items-center justify-between">
        <span className="shrink-0 text-[15px] font-bold tabular-nums">{trackClock(media.positionSec)}</span>
        <span className="inline-flex shrink-0 items-center gap-2 text-[20px] text-sub">
          <Icon name="vol" />
          <ProgressBar value={media.volume} label="Volume" className="w-[72px]" />
        </span>
        <span className="shrink-0 text-[15px] font-semibold tabular-nums text-sub">{trackClock(media.durationSec)}</span>
        <ScrubZone actions={actions} focus={focus} className="-inset-x-7 -top-5 -bottom-[18px]" hint="inset-y-0 left-14 flex items-center" />
      </div>
      <ProgressBar value={playedShare(media)} label="Track position" selected={focus?.scrubbing} fill="acc" head className="-mx-9" />
    </div>
  );
}
