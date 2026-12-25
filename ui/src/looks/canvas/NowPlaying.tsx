import { hasVolume, volumeLabel } from "../../components/lines";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { ScrubZone } from "../../components/ScrubZone";
import { isLive, longClock, playedShare, sourceLine, volumeText } from "../../data/media";
import type { Media } from "../../data/types";
import { LIVE } from "../../data/words";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** The four small controls are 60 px square and stand side by side. The outer two reach a little past the words' edge, so that what is drawn in them ends on it. */
const JUMP = "grid size-[60px] flex-none place-items-center text-[18px] font-bold";
const STEP = "grid size-[60px] flex-none place-items-center";

/**
 * The title: on one line at 58 px, or at 48 when it is a little too long for that, and otherwise
 * on two lines at 40. The box of a single line reaches past the letters on both sides, and is
 * pulled back by as much, so that cutting a long title never shaves a letter or the glow.
 */
const TITLE = {
  big: "mt-[-16px] -mb-5 pt-6 pb-6 truncate text-[58px] leading-[1] tracking-[-2px]",
  middle: "mt-[-16px] -mb-5 pt-6 pb-6 truncate text-[48px] leading-[1.1] tracking-[-1.5px]",
  twoLine: "mt-1 mb-0.5 line-clamp-2 break-words text-[40px] leading-[1.15] tracking-[-1px]",
};
/** The room for the title beside the transport, in px. */
const TITLE_ROOM = 400;

/** About how wide a letter of the title is, as a share of its size, measured in Figtree at this weight. */
function letterWidth(letter: string): number {
  if (/[\s.,:;'’!|iljI[\]]/.test(letter)) return 0.28;
  if (/[ftr()1-]/.test(letter)) return 0.42;
  if (/[mwMW@%]/.test(letter)) return 0.92;
  if (/[ACDGHKNOQUVXY04]/.test(letter)) return 0.74;
  // Everything else of the Latin alphabet. Other alphabets are drawn in a font of the system: taken as wider.
  if (letter < "\u0250") return 0.58;
  return letter < "\u0530" ? 0.7 : 1;
}

/** The size at which this title fits. Widths and not a count: "WE WILL ROCK" is wider than "Paper Lanterns". */
function titleClass(title: string): string {
  const letters = [...title.trim()];
  const width = letters.reduce((sum, letter) => sum + letterWidth(letter), 0);
  if (width * 58 - letters.length * 2 <= TITLE_ROOM) return TITLE.big;
  if (width * 48 - letters.length * 1.5 <= TITLE_ROOM) return TITLE.middle;
  return TITLE.twoLine;
}

/** Now playing: the words straight on the picture, the transport at their foot, the bars under both. */
export function NowPlaying({ media, actions, focus }: { media: Media; actions: Actions; focus?: Focus }) {
  const live = isLive(media);
  return (
    <div className="flex h-full flex-col justify-end px-8 leading-[normal]">
      {/* No cover to sit on here, so the buddy stands on the hillside, past where the words end. */}
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.65} className="flex items-end justify-between gap-7">
        <div className="min-w-0">
          <div className="h-[17px] truncate text-[14px] font-bold uppercase tracking-[1.8px] text-sub">
            {sourceLine(media)}
          </div>
          <h1 className={`-mx-6 px-6 font-extrabold text-shadow-title ${titleClass(media.title)}`}>
            {media.title}
          </h1>
          <div className="truncate text-[24px] font-medium text-fg/82">{media.artist}</div>
        </div>
        <div className={`flex flex-none items-center text-[30px] ${live ? "-mr-[15px]" : "-mx-3"}`}>
          {!live && (
            <button type="button" aria-label="Back 10 seconds" onClick={() => actions.seekBy(-10)} data-press="tint" className={JUMP}>
              −10
            </button>
          )}
          <button type="button" aria-label="Previous" onClick={() => actions.previousTrack()} data-press="tint" className={STEP}>
            <Icon name="prev" />
          </button>
          <button
            type="button"
            aria-label={media.playing ? "Pause" : "Play"}
            onClick={() => actions.togglePlay()}
            className="mx-[11px] grid size-[68px] flex-none place-items-center rounded-full bg-fg text-[26px] text-bk active:bg-fg/70"
          >
            <Icon name={media.playing ? "pause" : "play"} />
          </button>
          <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} data-press="tint" className={STEP}>
            <Icon name="next" />
          </button>
          {!live && (
            <button type="button" aria-label="Forward 10 seconds" onClick={() => actions.seekBy(10)} data-press="tint" className={JUMP}>
              +10
            </button>
          )}
        </div>
      </div>
      {/* A live stream has no end, so no bar: the words above it stay where they are. */}
      {live ? <div className="mt-[22px] h-1" /> : <ProgressBar value={playedShare(media)} label="Track position" selected={focus?.scrubbing} knob className="mt-[22px]" />}
      <div className="relative flex h-10 items-center justify-between text-[16px] font-semibold text-sub tabular-nums">
        <span>{live ? LIVE : longClock(media.positionSec)}</span>
        {/* Under the scrub zone, which leaves it alone: a tap on the volume never moves the track. */}
        <span data-not-scrub className="inline-flex h-full items-center gap-2 px-4 text-[20px]">
          <Icon name="vol" />
          {hasVolume(media) ? (
            <ProgressBar value={media.volume} label="Volume" className="w-[72px]" />
          ) : (
            <span role="img" aria-label={volumeLabel(media)} className="w-[72px] text-[16px]">
              {volumeText(media)}
            </span>
          )}
        </span>
        <span>{live ? "" : longClock(media.durationSec)}</span>
        {!live && <ScrubZone actions={actions} focus={focus} positionSec={media.positionSec} durationSec={media.durationSec} className="-inset-x-2 -top-[18px] bottom-0" hint="inset-y-0 left-20 flex items-center" />}
      </div>
    </div>
  );
}
