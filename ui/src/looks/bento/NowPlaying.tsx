import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { isLive, longClock, playedShare, sourceLine, titleSize } from "../../data/media";
import { whole } from "../../data/stats";
import { LIVE, UNKNOWN } from "../../data/words";
import type { ScreenProps } from "../registry";
import { CARD, GpuCard, LABEL, TimerCard } from "./MiniCard";

/** A quiet control of the transport. It has no fill, so it asks for the shared press tint (`data-press`). */
const CONTROL = "grid size-[50px] flex-none place-items-center";
/** The −10 and +10 jumps. */
const JUMP = `${CONTROL} text-[16px] font-bold text-sub`;

/**
 * Bento's Now playing: a wide card with the cover beside what is playing, then a row of three
 * cards: the transport, the timer, and the GPU.
 */
export function NowPlaying({ media, actions, pomodoro, stats, focus, open }: ScreenProps) {
  const live = isLive(media);
  const title = titleSize(media.title, {
    oneLine: "text-[46px] leading-[1.15] truncate",
    twoLine: "text-[34px] leading-[1.15] line-clamp-2 [overflow-wrap:anywhere]",
    max: 14,
  });
  // "–" when nobody has said how loud it is, which is not the same as silent.
  const volume = whole(media.volume === undefined ? undefined : media.volume * 100);
  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-2.5 px-6 pt-2.5 pb-3.5">
      <div className="grid min-h-0 grid-cols-[302px_minmax(0,1fr)] gap-2.5">
        <CoverArt className="min-h-0 rounded-look shadow-card" />
        {/* The buddy sits on the floor of the track's card, in the room under the track's length. The words
            stand a little above the middle, so that its steam or its thoughts stay clear of the time. */}
        <div data-buddy-spot data-buddy-at="bottom-right" className={`${CARD} flex flex-col justify-center px-[22px] pt-2.5 ${title.lines === 2 ? "pb-[42px]" : "pb-[26px]"}`}>
          <div className={`${LABEL} text-ok`}>{sourceLine(media)}</div>
          <h1 className={`mt-1 pb-1 font-extrabold tracking-[-1.2px] ${title.size}`}>{media.title}</h1>
          <div className="truncate text-[18px] leading-[normal] font-medium text-soft">{media.artist}</div>
          {/* A live stream has no length, so no bar and nothing to seek in. The word takes the place
              of the bar and its times, as high as they are, so the title stands where it always does. */}
          {live ? (
            <div className="mt-7 flex h-[33px] flex-none items-center gap-2.5 text-[18px] font-bold">
              <span aria-hidden="true" className={`size-2.5 flex-none rounded-full ${media.playing ? "bg-ok" : "bg-idle"}`} />
              {LIVE}
            </div>
          ) : (
            <>
              <ProgressBar value={playedShare(media)} label="Track position" selected={focus?.scrubbing} fill="ok" knob className="mt-7" />
              <div className="relative mt-[7px] flex justify-between text-[16px] leading-[normal] font-semibold text-sub tabular-nums">
                <span>{longClock(media.positionSec)}</span>
                <span>{longClock(media.durationSec)}</span>
                <ScrubZone
                  actions={actions}
                  focus={focus}
                  positionSec={media.positionSec}
                  durationSec={media.durationSec}
                  className="-inset-x-2 -top-7 -bottom-2"
                  // Between the two times: above the bar the words would run into a long title's artist.
                  hint="top-[3px] left-1/2 -translate-x-1/2"
                />
              </div>
            </>
          )}
        </div>
      </div>
      <div className="grid min-h-0 grid-cols-[2.7fr_1fr_1fr] gap-2.5">
        <div className={`${CARD} flex items-center justify-between px-4 text-[26px]`}>
          {live ? (
            <span className={CONTROL} />
          ) : (
            <button type="button" aria-label="Back 10 seconds" onClick={() => actions.seekBy(-10)} data-press="tint" className={JUMP}>
              −10
            </button>
          )}
          <button type="button" aria-label="Previous" onClick={() => actions.previousTrack()} data-press="tint" className={CONTROL}>
            <Icon name="prev" />
          </button>
          <button
            type="button"
            aria-label={media.playing ? "Pause" : "Play"}
            onClick={() => actions.togglePlay()}
            className="grid size-16 flex-none place-items-center rounded-full bg-ok text-ink active:bg-ok/75"
          >
            <Icon name={media.playing ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} data-press="tint" className={CONTROL}>
            <Icon name="next" />
          </button>
          {live ? (
            <span className={CONTROL} />
          ) : (
            <button type="button" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} data-press="tint" className={JUMP}>
              +10
            </button>
          )}
          {/* A figure and not a bar: a bar here looks like something to drag. The dial is the volume. */}
          <div role="img" aria-label={volume === UNKNOWN ? "Volume not known" : `Volume ${volume}%`} className="flex w-[58px] flex-none items-center gap-1.5 text-[20px] text-sub">
            <Icon name="vol" />
            <span className="text-[16px] font-bold tabular-nums">{volume}</span>
          </div>
        </div>
        <TimerCard pomodoro={pomodoro} open={open} />
        <GpuCard stats={stats} open={open} />
      </div>
    </div>
  );
}
