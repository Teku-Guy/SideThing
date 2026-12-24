import type { Media } from "../data/types";

/** The overlay arc, from the prototype: a full 800x480 SVG, radius 190, hugging the right edge. `aboveOverlay.ts` keeps the buddy off it. */
const ARC_PATH = "M717.9 385.5A190 190 0 0 1 717.9 94.5";

/**
 * The volume, shown over any screen while the dial turns and for a moment after.
 * A shade wash over the right of the screen, an arc at the right edge filled by
 * the volume, and the level in big type beside it. Token classes only, so every
 * look and both modes draw it right.
 */
export function VolumeOverlay({ media }: { media: Media }) {
  const volume = Number.isFinite(media.volume) ? Math.max(0, Math.min(1, media.volume)) : 0;
  const percent = Math.round(volume * 100);
  return (
    <div data-volume role="status" aria-label={`Volume ${percent} percent`} className="pointer-events-none absolute inset-0 z-20">
      {/* Hides the screen behind the words and the arc, then fades to nothing on the left. White in
          light mode whatever the look's shade is: Liquid's is navy there, as dark as its text. */}
      <div className="absolute inset-0 bg-linear-to-l from-shade/98 via-shade/97 via-58% to-shade/0 in-[[data-mode=light]]:from-white/98 in-[[data-mode=light]]:via-white/97 in-[[data-mode=light]]:to-white/0" />
      {/* The dial arc: a faint full track, and the filled part in the accent. */}
      <svg width="800" height="480" aria-hidden="true" className="absolute inset-0">
        <path d={ARC_PATH} fill="none" strokeWidth="14" strokeLinecap="round" className="stroke-fg/16" />
        {/* At 0 a zero-length round dash would draw a dot, so only the track shows. */}
        {volume > 0 && (
          <path
            d={ARC_PATH}
            pathLength={1}
            fill="none"
            strokeDasharray={`${volume} 1`}
            strokeWidth="14"
            strokeLinecap="round"
            className="stroke-acc"
          />
        )}
      </svg>
      <div data-overlay-box className="absolute right-[176px] top-1/2 max-w-[440px] -translate-y-1/2 text-right">
        <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase">Volume</div>
        <div className="text-[104px] leading-[1.05] font-display tracking-[-2px] text-fg tabular-nums">{percent}</div>
        <div className="truncate text-[15px] font-medium text-fg/68">{media.output}</div>
      </div>
    </div>
  );
}
