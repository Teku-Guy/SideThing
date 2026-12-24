import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { isLive, longClock, playedShare, sourceLine, titleSize } from "../../data/media";
import type { Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

const JUMP = "-mx-1.5 grid h-[60px] w-12 place-items-center text-[15px] font-bold text-sub rounded-full active:bg-fg/20";
const STEP = "box-content -m-4 rounded-full p-4 active:bg-fg/20";

/** Now playing: the cover, what is playing where, the track bar and the transport. */
export function NowPlayingScreen({ media, actions, focus }: { media: Media; actions: Actions; focus?: Focus }) {
  const played = playedShare(media);
  // A stream has no length: there is no place in it to draw, and nothing to jump through.
  const live = isLive(media);
  const title = titleSize(media.title, {
    oneLine: "truncate text-[48px] leading-[1.04] tracking-[-1.4px]",
    twoLine: "line-clamp-2 text-[36px] leading-[1.1] tracking-[-0.8px] break-words",
    max: 19,
  });
  return (
    <div className="flex h-full flex-col px-7 pt-2.5">
      <div className="flex-1" />
      {/* The buddy stands on top of the cover, so what it says runs over clear space, not the track. */}
      <div className="grid grid-cols-[224px_1fr] items-center gap-7" data-breathe={media.playing || undefined} data-buddy-spot data-buddy-at="above" data-buddy-shift={0.21}>
        <CoverArt className="size-[224px] rounded-[8px] shadow-[var(--st-cover-shadow)]" />
        <div className="min-w-0 leading-[normal]">
          <span className="flex min-w-0 items-center gap-[7px] text-[15px] font-bold text-acc">
            <Icon name="pc" /> <span className="truncate">{sourceLine(media, "device")}</span>
          </span>
          <h1 className={`-mb-1 mt-2.5 pb-2 font-extrabold ${title.size}`}>{media.title}</h1>
          <div className="truncate text-[21px] font-medium text-fg/72">{media.artist}</div>
          {!live && (
            <>
              <ProgressBar value={played} label="Track position" selected={focus?.scrubbing} knob className="mt-[30px]" />
              <div className="relative mt-[7px] flex justify-between text-[16px] font-semibold tabular-nums text-fg/70">
                <span>{longClock(media.positionSec)}</span>
                <span>{longClock(media.durationSec)}</span>
                <ScrubZone actions={actions} focus={focus} positionSec={media.positionSec} durationSec={media.durationSec} className="-inset-x-2 -top-7 -bottom-2" />
              </div>
            </>
          )}
        </div>
      </div>
      <div className="flex-1" />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center">
        <span />
        <div className="flex items-center gap-[30px] text-[28px]">
          {!live && (
            <button type="button" aria-label="Back 10 seconds" onClick={() => actions.seekBy(-10)} className={JUMP}>
              −10
            </button>
          )}
          <button type="button" aria-label="Previous" onClick={() => actions.previousTrack()} className={STEP}>
            <Icon name="prev" />
          </button>
          <button
            type="button"
            aria-label={media.playing ? "Pause" : "Play"}
            onClick={() => actions.togglePlay()}
            className="grid size-16 place-items-center rounded-full bg-fg text-[26px] text-shade active:opacity-75"
          >
            <Icon name={media.playing ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} className={STEP}>
            <Icon name="next" />
          </button>
          {!live && (
            <button type="button" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} className={JUMP}>
              +10
            </button>
          )}
        </div>
        <div className="text-right">
          <div className="inline-flex items-center gap-2 text-[20px] text-fg/70">
            <Icon name="vol" />
            <ProgressBar value={media.volume} label="Volume" className="w-[72px]" />
          </div>
        </div>
      </div>
      <div className="h-6" />
    </div>
  );
}
