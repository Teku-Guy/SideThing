import { Icon, type IconName } from "../components/Icon";

/**
 * Shown while a held-only tile (Sleep, Shut down) is being held: how far the hold has got, what
 * it will do, and how to back out. This is the plain first version; ticket 038 gives it the
 * prototype's look.
 */
export function HoldOverlay({ label, icon, progress }: { label: string; icon: IconName; progress: number }) {
  const percent = Math.round(Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0)) * 100);
  return (
    <div
      role="status"
      aria-label={`Keep holding to ${label.toLowerCase()}, ${percent} percent`}
      className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-shade/66"
    >
      <div className="rounded-look border border-line bg-surface px-10 py-8 text-center">
        <div className="flex items-center justify-center gap-3 text-[40px] leading-none font-extrabold tabular-nums text-bad">
          <Icon name={icon} />
          {percent}%
        </div>
        <div className="mt-2 text-[22px] font-extrabold">Keep holding to {label.toLowerCase()}</div>
        <div className="text-[15px] text-sub">Let go to cancel</div>
      </div>
    </div>
  );
}
