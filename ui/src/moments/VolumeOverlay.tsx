import type { Media } from "../data/types";

/** The overlay arc, from the prototype: a full 800x480 SVG, radius 190, hugging the right edge. `aboveOverlay.ts` keeps the buddy off it. */
const ARC_PATH = "M717.9 385.5A190 190 0 0 1 717.9 94.5";

/** Solid over the middle half of an ellipse round the words and the arc, then eased out so its rim is not seen. */
const POOL =
  "radial-gradient(580px 380px at 600px 240px, rgb(var(--pool)) 50%, rgb(var(--pool) / 0.86) 62%, rgb(var(--pool) / 0.45) 78%, rgb(var(--pool) / 0.12) 92%, rgb(var(--pool) / 0))";

/**
 * The volume, shown over any screen while the dial turns and for a moment after.
 * A pool of shade behind the words and the arc that thins out towards the edges, so
 * the look stays in sight, an arc at the right edge filled by the volume, and the level
 * in big type beside it. Token classes only, so every look and both modes draw it right.
 */
export function VolumeOverlay({ media }: { media: Media }) {
  const volume = Number.isFinite(media.volume) ? Math.max(0, Math.min(1, media.volume)) : 0;
  const percent = Math.round(volume * 100);
  return (
    <div data-volume role="status" aria-label={`Volume ${percent} percent`} className="pointer-events-none absolute inset-0 z-20">
      {/* Solid behind the words and the arc: at 97% a title still showed through as a ghost. In light
          it is the look's own background; in dark the shade, as Liquid's background is a bright blue. */}
      <div
        className="absolute inset-0 [--pool:var(--st-shade)] in-[[data-mode=light]]:[--pool:var(--st-bk)]"
        style={{ backgroundImage: POOL }}
      />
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
      <div data-overlay-box className="absolute right-[186px] top-1/2 max-w-[290px] -translate-y-1/2 text-right">
        <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase">Volume</div>
        <div className="text-[104px] leading-[1.05] font-display text-fg tabular-nums">{percent}</div>
        <div className="truncate text-[15px] font-medium text-fg/68">{media.output}</div>
      </div>
    </div>
  );
}
