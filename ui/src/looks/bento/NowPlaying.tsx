import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { playedShare, trackClock } from "../../data/media";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import type { Media, Pomodoro, Stats } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** A bento card: a flat fill, a hairline edge made of the text colour at 6%, and its whole shadow. */
const CARD = "min-w-0 rounded-look border border-fg/6 bg-card shadow-card";
/** Lines the prototype leaves at the font's own height. The app's root sets 1.5, which would
    push every line in a centred card a little apart from the slice. */
const TIGHT = "leading-[normal]";
/** The −10 and +10 jumps: the number centred in a 48x60 control, pulled in so the row fits. */
const JUMP = "-mx-1.5 grid h-[60px] min-w-12 place-items-center text-[15px] font-bold text-sub";
/** A transport arrow: a 26 px glyph with 16 px of hit area all round. */
const ARROW = "box-content -m-4 p-4";
/** The small title of a card: "Focus", "GPU 0". */
const LABEL = `text-[14px] font-bold uppercase tracking-[1.2px] text-sub ${TIGHT}`;
/** The figure a small card is about. */
const FIGURE = "mt-1 text-[26px] font-extrabold leading-[1.1] tracking-[-1px] tabular-nums";
/** A small card: its title at the top, the figure under it, the bar at the bottom. */
const SMALL = `${CARD} flex flex-col px-4 py-3`;

/** A reading that is missing or not a number reads as 0, so the screen never prints NaN. */
function reading(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : 0;
}

/**
 * Bento's Now playing: a wide card with the cover beside what is playing, then a row of three
 * cards — the transport, the focus block, and the first GPU the machine reports.
 *
 * The two small cards show what else the machine is doing, from the same data the Pomodoro
 * and Stats screens show. Both are optional, so the screen can still be drawn on its own.
 */
export function NowPlaying({
  media,
  actions,
  pomodoro,
  stats,
  focus,
}: {
  media: Media;
  actions: Actions;
  pomodoro?: Pomodoro;
  stats?: Stats;
  focus?: Focus;
}) {
  const played = playedShare(media);
  const block = pomodoro ? pomodoro.blocks[pomodoro.current] : undefined;
  const gpu = stats?.gpus?.[0];
  const load = reading(gpu?.load);
  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-2.5 px-6 pb-3.5 pt-2.5">
      <div className="grid min-h-0 grid-cols-[302px_minmax(0,1fr)] gap-2.5">
        <CoverArt className="min-h-0 rounded-look shadow-card" />
        {/* The buddy sits on the floor of the track's card, in the room under the track's length. */}
        <div data-buddy-spot data-buddy-at="bottom-right" className={`flex flex-col justify-center px-[22px] py-[18px] ${CARD}`}>
          <div className={`truncate text-[14px] font-bold uppercase tracking-[1.2px] text-ok ${TIGHT}`}>{`${media.app} · ${media.device}`}</div>
          <h1 className="-mb-[4px] mt-[6px] truncate pb-[6px] text-[38px] font-extrabold leading-[1.05] tracking-[-1.2px]">
            {media.title}
          </h1>
          <div className={`truncate text-[18px] font-medium text-soft ${TIGHT}`}>{media.artist}</div>
          <ProgressBar value={played} label="Track position" selected={focus?.scrubbing} fill="ok" knob className="mt-7" />
          <div className={`relative mt-[7px] flex justify-between text-[14px] font-semibold tabular-nums text-sub ${TIGHT}`}>
            <span>{trackClock(media.positionSec)}</span>
            <span>{trackClock(media.durationSec)}</span>
            <ScrubZone actions={actions} focus={focus} className="-inset-x-2 -top-7 -bottom-2" />
          </div>
        </div>
      </div>
      <div className="grid min-h-0 grid-cols-[2.7fr_1fr_1fr] gap-2.5">
        <div className={`${CARD} px-[18px]`}>
          <div className="flex h-full items-center justify-between px-2.5 text-[26px]">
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
              className="grid size-16 flex-none place-items-center rounded-full bg-ok text-[26px] text-ink"
            >
              <Icon name={media.playing ? "pause" : "play"} />
            </button>
            <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} className={ARROW}>
              <Icon name="next" />
            </button>
            <button type="button" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} className={JUMP}>
              +10
            </button>
            <div className="inline-flex items-center gap-2 text-[20px] text-sub">
              <Icon name="vol" />
              <ProgressBar value={media.volume} label="Volume" className="w-[72px]" />
            </div>
          </div>
        </div>
        <div className={SMALL}>
          <div className={LABEL}>Focus</div>
          <div className={FIGURE}>{timeLeft(pomodoro?.leftSec ?? 0)}</div>
          <ProgressBar
            value={elapsedShare((block?.minutes ?? 0) * 60, pomodoro?.leftSec ?? 0)}
            label="Focus block"
            fill="acc"
            className="mt-2"
          />
        </div>
        {gpu && (
          <div className={SMALL}>
            <div className={LABEL}>{gpu.name}</div>
            <div className={FIGURE}>{`${Math.round(load)}%`}</div>
            <ProgressBar value={load / 100} label={`${gpu.name} load`} fill="warn" className="mt-2" />
          </div>
        )}
      </div>
    </div>
  );
}
