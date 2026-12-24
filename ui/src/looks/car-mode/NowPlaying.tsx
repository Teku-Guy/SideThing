import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { isLive, longClock, playedShare, sourceLine, titleSize } from "../../data/media";
import type { ScreenProps } from "../registry";

/** A −10 or +10 jump: a 48x60 target with the number centred in it. */
const JUMP = "-mx-1.5 grid h-[60px] w-12 place-items-center rounded-[10px] text-[20px] font-bold text-sub active:bg-chip active:text-fg";
const SKIP = "box-content -m-4 rounded-full p-4 active:bg-chip";

/** Car Mode's Now playing: the cover on the right, very large type, and the transport below. */
export function NowPlaying({ media, actions, focus }: ScreenProps) {
  const live = isLive(media);
  const scrubbing = focus?.scrubbing === true;
  const title = titleSize(media.title, {
    oneLine: "truncate text-[62px] leading-[1.1] tracking-[-2.2px]",
    twoLine: "line-clamp-2 break-words text-[44px] leading-[1.1] tracking-[-1.2px]",
    max: 14,
  });
  return (
    // data-car-now: the warm glow behind the cover is drawn only while there is a cover (tokens.css).
    <div data-car-now className="flex h-full flex-col px-9 pt-3.5 pb-4">
      <div className="flex-1" />
      {/* This corner of the row is the cover's own corner: the buddy sits on the art. */}
      <div data-buddy-spot data-buddy-at="bottom-right" className="grid grid-cols-[1fr_236px] items-center gap-7">
        <div className="min-w-0 leading-[normal]">
          <div className="truncate text-[18px] font-bold tracking-[2px] text-acc uppercase">{sourceLine(media, "app")}</div>
          <h1 className={`mt-2 font-extrabold ${title.size}`}>{media.title}</h1>
          <div className="truncate text-[27px] font-medium text-sub">{media.artist}</div>
          <div className="mt-[30px] flex items-center gap-[26px] text-[34px]">
            {!live && (
              <button type="button" aria-label="Back 10 seconds" onClick={() => actions.seekBy(-10)} className={JUMP}>
                −10
              </button>
            )}
            <button type="button" aria-label="Previous" onClick={() => actions.previousTrack()} className={SKIP}>
              <Icon name="prev" />
            </button>
            <button
              type="button"
              aria-label={media.playing ? "Pause" : "Play"}
              onClick={() => actions.togglePlay()}
              className="grid size-[70px] flex-none place-items-center rounded-full bg-acc text-[28px] text-ink active:bg-fg active:text-bk"
            >
              <Icon name={media.playing ? "pause" : "play"} />
            </button>
            <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} className={SKIP}>
              <Icon name="next" />
            </button>
            {!live && (
              <button type="button" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} className={JUMP}>
                +10
              </button>
            )}
            {/* Up here, clear of the track bar: a tap on the volume must not start scrubbing. */}
            <span className="ml-auto inline-flex min-w-0 items-center gap-2 text-[20px] text-sub">
              <Icon name="vol" />
              <ProgressBar value={media.volume} label="Volume" className="w-[72px]" />
            </span>
          </div>
        </div>
        <CoverArt className="size-[236px] rounded-xl shadow-art" />
      </div>
      <div className="flex-1" />
      {live ? (
        <div className="h-[42px] text-[18px] font-bold text-acc">Live</div>
      ) : (
        <>
          <div className="relative mb-2.5 flex h-[26px] items-end justify-between text-[18px] leading-[26px] tabular-nums">
            <span className={`shrink-0 font-bold ${scrubbing ? "text-[26px] text-acc" : ""}`}>{longClock(media.positionSec)}</span>
            <span className="shrink-0 font-semibold text-sub">{longClock(media.durationSec)}</span>
            <ScrubZone
              actions={actions}
              focus={focus}
              positionSec={media.positionSec}
              durationSec={media.durationSec}
              className="-inset-x-9 -top-1.5 -bottom-8"
              hint="inset-x-0 -top-6 text-center text-[20px]!"
            />
          </div>
          {/* Lifted off the edge of the screen, where the timer frame runs. */}
          <ProgressBar value={playedShare(media)} label="Track position" selected={scrubbing} fill="acc" head knob className="rounded-full!" />
        </>
      )}
    </div>
  );
}
