import type { Media } from "../data/types";

/**
 * The volume, shown over any screen while the dial turns and for a moment after.
 * This is the plain first version. Ticket 037 gives it the prototype's look.
 */
export function VolumeOverlay({ media }: { media: Media }) {
  const percent = Math.round(Math.max(0, Math.min(1, Number.isFinite(media.volume) ? media.volume : 0)) * 100);
  return (
    <div role="status" aria-label={`Volume ${percent} percent`} className="pointer-events-none absolute inset-0 z-20">
      <div className="absolute right-6 top-1/2 -translate-y-1/2 rounded-look bg-surface px-6 py-4 text-right">
        <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase">Volume</div>
        <div className="text-[64px] leading-none font-extrabold tabular-nums">{percent}</div>
        <div className="text-[15px] text-sub">{media.output}</div>
      </div>
    </div>
  );
}
