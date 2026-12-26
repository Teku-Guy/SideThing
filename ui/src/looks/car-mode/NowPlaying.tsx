import { CoverArt } from "../../components/CoverArt";
import { hasVolume, volumeLabel } from "../../components/lines";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { isLive, longClock, playedShare, sourceLine, titleSize, volumeText } from "../../data/media";
import { LIVE } from "../../data/words";
import type { ScreenProps } from "../registry";

/** A −10 or +10 jump: a 48x60 target with the number centred in it. */
const JUMP = "-mx-1.5 grid h-[60px] w-12 flex-none place-items-center text-[20px] font-bold text-sub active:text-fg";
const SKIP = "box-content -m-4 flex-none p-4";

/**
 * Car Mode's Now playing: the cover on the right, very large type, and the transport below. The
 * words start level with the cover's top and the transport ends level with its foot, so neither
 * moves when a long title takes two lines, or in a live stream, which has no track bar.
 * The track bar runs the full width of the screen along its bottom edge. While a phase runs the
 * timer frame is there, so the bar is lifted off the edge and stands between the margins.
 */
export function NowPlaying({ media, pomodoro, actions, focus }: ScreenProps) {
  const live = isLive(media);
  const scrubbing = focus?.scrubbing === true;
  const title = titleSize(media.title, {
    oneLine: "mt-1.5 truncate text-[62px] leading-[70px] tracking-[-2.2px]",
    twoLine: "mt-1 line-clamp-2 break-words text-[42px] leading-[46px] tracking-[-1.2px]",
    max: 14,
  });
  return (
    <div className="flex h-full flex-col px-9 pt-[84px] pb-3">
      {/* The warm glow behind the cover. It reaches up behind the tabs, so it lies under everything. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-[92px] -right-[120px] -z-10 size-[560px]"
        style={{ backgroundImage: "var(--st-cover-glow)" }}
      />
      {/* This corner of the row is the cover's own corner: the buddy sits on the art. */}
      <div data-buddy-spot data-buddy-at="bottom-right" className="grid h-[236px] shrink-0 grid-cols-[minmax(0,1fr)_236px] gap-7">
        <div className="flex min-w-0 flex-col">
          <div className="h-[22px] shrink-0 truncate text-[18px] leading-[22px] font-bold tracking-[2px] text-acc uppercase">{sourceLine(media, "app")}</div>
          <h1 className={`shrink-0 font-extrabold ${title.size}`}>{media.title}</h1>
          <div className="shrink-0 truncate text-[27px] leading-[34px] font-medium text-sub">{media.artist}</div>
          <div className="mt-auto flex h-[70px] shrink-0 items-center gap-[30px] text-[34px]">
            {!live && (
              <button type="button" data-press="tint" aria-label="Back 10 seconds" onClick={() => actions.seekBy(-10)} className={JUMP}>
                −10
              </button>
            )}
            <button type="button" data-press="tint" aria-label="Previous" onClick={() => actions.previousTrack()} className={SKIP}>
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
            <button type="button" data-press="tint" aria-label="Next" onClick={() => actions.nextTrack()} className={SKIP}>
              <Icon name="next" />
            </button>
            {!live && (
              <button type="button" data-press="tint" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} className={JUMP}>
                +10
              </button>
            )}
          </div>
        </div>
        <CoverArt art={media.art} className="size-[236px] rounded-xl shadow-art" />
      </div>
      <div className="relative mt-auto mb-2 flex h-[26px] items-center justify-between text-[18px] leading-[26px] tabular-nums">
        {live ? (
          <span className="font-bold text-acc">{LIVE}</span>
        ) : (
          <>
            <span className={`shrink-0 font-bold ${scrubbing ? "-translate-y-1 text-[26px] text-acc" : ""}`}>{longClock(media.positionSec)}</span>
            <span className="shrink-0 font-semibold text-sub">{longClock(media.durationSec)}</span>
            <ScrubZone
              actions={actions}
              focus={focus}
              positionSec={media.positionSec}
              durationSec={media.durationSec}
              className="-inset-x-9 -top-1.5 -bottom-[26px]"
              hint="inset-x-0 -top-2 text-center text-[20px]!"
            />
          </>
        )}
        {/* In the middle whatever the times are. A tap on it must not move the track. While the dial
            has the track, the words that say so stand here instead. */}
        <span
          data-not-scrub
          className={`absolute inset-y-0 left-1/2 -ml-[50px] inline-flex items-center gap-2 text-[20px] text-sub ${scrubbing ? "invisible" : ""}`}
        >
          <Icon name="vol" />
          {hasVolume(media) ? (
            <ProgressBar value={media.volume} label="Volume" className="w-[72px]" />
          ) : (
            <span role="img" aria-label={volumeLabel(media)} className="w-[72px] text-[18px]">
              {volumeText(media)}
            </span>
          )}
        </span>
      </div>
      {/* The room is kept in every state, so nothing else moves when the bar does, or when there is none. */}
      <div className="h-1.5">
        {!live && (
          <div className={pomodoro.state === "running" ? "" : "absolute inset-x-0 bottom-0"}>
            <ProgressBar
              value={playedShare(media)}
              label="Track position"
              selected={scrubbing}
              fill="acc"
              head
              knob
            />
          </div>
        )}
      </div>
    </div>
  );
}
