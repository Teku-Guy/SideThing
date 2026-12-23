import { Icon } from "../components/Icon";
import { ProgressBar } from "../components/ProgressBar";
import type { Media } from "../data/types";

/** The cover: the prototype's drawn sunset, which lives in the look as --st-cover. */
function CoverArt() {
  return (
    <div
      aria-hidden="true"
      className="size-[224px] rounded-[8px] shadow-[0_18px_48px_black] shadow-shade/55"
      style={{ backgroundImage: "var(--st-cover)" }}
    />
  );
}

/** A track time the way the prototype writes one: "1:48", "4:12". */
function clock(sec: number): string {
  const whole = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

const JUMP = "-mx-1.5 grid h-[60px] w-12 place-items-center text-[15px] font-bold text-sub";

/** Now playing: the cover, what is playing where, the track bar and the transport. */
export function NowPlayingScreen({ media }: { media: Media }) {
  const known = Number.isFinite(media.positionSec) && Number.isFinite(media.durationSec) && media.durationSec > 0;
  const played = known ? media.positionSec / media.durationSec : 0;
  return (
    <div className="flex h-full flex-col px-7 pt-2.5">
      <div className="flex-1" />
      <div className="grid grid-cols-[224px_1fr] items-center gap-7">
        <CoverArt />
        <div className="min-w-0 leading-[normal]">
          <span className="inline-flex items-center gap-[7px] text-[15px] font-bold text-acc">
            <Icon name="pc" /> {media.source}
          </span>
          <h1 className="mb-1 mt-2.5 truncate text-[48px] font-extrabold leading-[1.04] tracking-[-1.4px]">{media.title}</h1>
          <div className="truncate text-[21px] font-medium text-fg/72">{media.artist}</div>
          <ProgressBar value={played} label="Track position" knob className="mt-[30px]" />
          <div className="mt-[7px] flex justify-between text-[14px] font-semibold tabular-nums text-fg/70">
            <span>{clock(media.positionSec)}</span>
            <span>{clock(media.durationSec)}</span>
          </div>
        </div>
      </div>
      <div className="flex-1" />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center">
        <span />
        <div className="flex items-center gap-[30px] text-[28px]">
          <button type="button" aria-label="Back 10 seconds" className={JUMP}>
            −10
          </button>
          <button type="button" aria-label="Previous" className="box-content -m-4 p-4">
            <Icon name="prev" />
          </button>
          <button
            type="button"
            aria-label={media.playing ? "Pause" : "Play"}
            className="grid size-16 place-items-center rounded-full bg-fg text-[26px] text-shade"
          >
            <Icon name={media.playing ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next" className="box-content -m-4 p-4">
            <Icon name="next" />
          </button>
          <button type="button" aria-label="Forward 10 seconds" className={JUMP}>
            +10
          </button>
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
