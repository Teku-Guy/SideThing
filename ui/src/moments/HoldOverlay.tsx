import { Icon, type IconName } from "../components/Icon";

/**
 * Shown while a held-only tile (Sleep, Shut down) is being held: how far the hold has got, what
 * it will do, and how to back out. A shade scrim over the whole screen, a card in the middle, and
 * a ring that fills clockwise from the top as the hold runs. Token classes only, so every look and
 * both modes draw it right.
 */
export function HoldOverlay({ label, icon, progress }: { label: string; icon: IconName; progress: number }) {
  const held = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const percent = Math.round(held * 100);
  return (
    <div
      role="status"
      aria-label={`Keep holding to ${label.toLowerCase()}, ${percent} percent`}
      className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-shade/66"
    >
      <div data-overlay-box className="flex h-[272px] w-[420px] flex-col items-center justify-center gap-[6px] rounded-look border border-line bg-surface text-center backdrop-blur-xl shadow-[0_24px_60px_black] shadow-shade/55">
        <div className="relative mb-[10px] size-[124px]">
          {/* The ring: a faint full track, and the part of the hold gone in the danger colour.
              Rotated -90 degrees so it starts at the top and fills clockwise. */}
          <svg width="124" height="124" aria-hidden="true" className="-rotate-90">
            <circle cx={62} cy={62} r={52} fill="none" strokeWidth={8} className="stroke-fg/14" />
            {/* At 0 a zero-length round dash would draw a dot, so only the track shows. */}
            {held > 0 && (
              <circle
                cx={62}
                cy={62}
                r={52}
                pathLength={1}
                fill="none"
                strokeDasharray={`${held} 1`}
                strokeWidth={8}
                strokeLinecap="round"
                className="stroke-bad"
              />
            )}
          </svg>
          <div className="absolute inset-0 grid place-items-center text-[44px] text-bad">
            <Icon name={icon} />
          </div>
        </div>
        <div className="text-[22px] leading-[28px] font-extrabold tracking-[-0.3px]">{`Keep holding to ${label.toLowerCase()}`}</div>
        <div className="text-[15px] leading-[1.1] font-medium text-fg/68">Let go to cancel</div>
      </div>
    </div>
  );
}
