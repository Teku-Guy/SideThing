import { Icon } from "../components/Icon";
import { hasVolume, volumeLabel } from "../components/lines";
import { volumeText } from "../data/media";
import type { Media } from "../data/types";

/** Three quarters of a circle, radius 84 in a box of 200, open at the bottom. */
const ARC = "M40.6 159.4A84 84 0 1 1 159.4 159.4";

/** The speaker of the `vol` icon, crossed out. */
function Silent() {
  return (
    <svg data-silent viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9v6h4l5 4V5L8 9zM16.5 9.5l5 5M21.5 9.5l-5 5" />
    </svg>
  );
}

/**
 * The volume, shown over any screen while the dial turns and for a moment after: a small panel at
 * the right edge, beside the dial, in the look's own surface. An arc filled by the volume with the
 * level in big type inside it, and which speaker it is. In the arc's opening stands a speaker, at 0
 * one that is crossed out, and at 100 the word "Max". A volume nobody reported is "–", with no arc at
 * all, because an empty one would say 0. Nothing outside the panel is covered or dimmed.
 * Token classes only, so every look and both modes draw it right.
 */
export function VolumeOverlay({ media }: { media: Media }) {
  const volume = Number.isFinite(media.volume) ? Math.max(0, Math.min(1, media.volume)) : 0;
  const percent = Math.round(volume * 100);
  const known = hasVolume(media);
  return (
    <div data-moment data-volume role="status" aria-label={volumeLabel(media)} className="pointer-events-none absolute inset-0 z-20">
      <div
        data-overlay-box
        data-float
        className="absolute top-[108px] right-4 flex h-[264px] w-[232px] flex-col items-center rounded-look border border-line px-4 pt-3.5 leading-[normal] shadow-[0_12px_32px_black] shadow-shade/45 in-[[data-mode=light]]:shadow-black/20"
      >
        <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase">Volume</div>
        <div className="relative mt-1 size-[190px] shrink-0">
          <svg viewBox="0 0 200 200" width="190" height="190" aria-hidden="true" className="absolute inset-0">
            {known && <path d={ARC} fill="none" strokeWidth="13" strokeLinecap="round" className="stroke-fg/16" />}
            {/* At 0 a zero-length round dash would draw a dot, so only the track shows. */}
            {known && percent > 0 && <path d={ARC} pathLength={1} fill="none" strokeDasharray={`${volume} 1`} strokeWidth="13" strokeLinecap="round" className="stroke-acc" />}
          </svg>
          <div className="absolute inset-x-0 bottom-3 grid h-8 place-items-center text-[28px] text-sub">
            {known && percent === 0 ? <Silent /> : percent === 100 ? <span className="text-[20px] font-bold text-acc">Max</span> : <Icon name="vol" />}
          </div>
          {/* "100%" is a step smaller, or its sign would lie on the arc. */}
          <div className={`absolute inset-0 grid place-items-center pb-2 ${percent === 100 ? "text-[58px]" : "text-[72px]"} leading-none font-display tracking-[-2px] text-fg tabular-nums`}>
            <span>
              {volumeText(media).replace("%", "")}
              {known && <span className="ml-0.5 text-[24px] tracking-normal text-sub">%</span>}
            </span>
          </div>
        </div>
        <div className="-mt-1 max-w-full truncate text-[15px] font-medium text-sub">{media.output}</div>
      </div>
    </div>
  );
}
