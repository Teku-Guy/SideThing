import { useEffect, useState } from "react";
import { Icon, type IconName } from "../components/Icon";
import { HOLD_CARD, holdCardPlace, type Box } from "./aboveOverlay";
import { boxesOf } from "./useBuddyPlace";

/** Where the held tile and the small buddy are drawn, each null when it is not on the screen. */
function placeNow(label: string) {
  const stage = document.querySelector<HTMLElement>("[data-stage]");
  if (!stage) return holdCardPlace(null);
  const seen = (box: Box | undefined) => (box && box.width > 0 && box.height > 0 ? box : null);
  // Every look spreads `holdProps` on a tile that asks for a hold, and that marks its button.
  const at = [...stage.querySelectorAll("main button[data-no-swipe]")].findIndex((button) => button.textContent?.includes(label));
  return holdCardPlace(seen(boxesOf(stage, "[data-buddy]")[0]), at < 0 ? null : seen(boxesOf(stage, "main button[data-no-swipe]")[at]));
}

/**
 * Shown while a held-only tile (Sleep, Shut down) is being held: how far the hold has got, what
 * it will do and, given `pc`, to which machine, and how to back out. A shade over the whole screen,
 * and a card with a ring that fills clockwise from the top as the hold runs. The card keeps clear
 * of the tile, which is under a finger, and of the small buddy (`holdCardPlace`). Token classes
 * only, so every look and both modes draw it right.
 */
export function HoldOverlay({ label, icon, progress, pc }: { label: string; icon: IconName; progress: number; pc?: string }) {
  const held = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const percent = Math.round(held * 100);
  const [place, setPlace] = useState(() => placeNow(label));
  // Once more after the first draw, for a page that opens with the hold already up: the tile and
  // the buddy are not there yet when the card is first placed. After that the card stays where it is.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setPlace((now) => {
        const next = placeNow(label);
        return next.x === now.x && next.y === now.y ? now : next;
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [label]);
  return (
    <div
      data-moment
      role="status"
      aria-label={`${label}. Keep holding${pc ? ` · ${pc}` : ""}, ${percent} percent`}
      className="pointer-events-none absolute inset-0 z-20 bg-shade/66"
    >
      <div
        data-overlay-box
        data-float
        style={{ left: place.x, top: place.y, width: HOLD_CARD.width, height: HOLD_CARD.height }}
        className="absolute flex items-center gap-4 rounded-look border border-line px-5 shadow-[0_24px_60px_black] shadow-shade/55 in-[[data-mode=light]]:shadow-black/25"
      >
        <div className="relative size-[104px] shrink-0">
          {/* The ring: a faint full track, and the part of the hold gone in the danger colour.
              Rotated -90 degrees so it starts at the top and fills clockwise. */}
          <svg viewBox="0 0 104 104" width="104" height="104" aria-hidden="true" className="-rotate-90">
            <circle cx={52} cy={52} r={47} fill="none" strokeWidth={8} className="stroke-fg/14" />
            {/* At 0 a zero-length round dash would draw a dot, so only the track shows. */}
            {held > 0 && (
              <circle cx={52} cy={52} r={47} pathLength={1} fill="none" strokeDasharray={`${held} 1`} strokeWidth={8} strokeLinecap="round" className="stroke-bad" />
            )}
          </svg>
          <div className="absolute inset-0 grid place-items-center text-[40px] text-bad">
            <Icon name={icon} />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-[24px] leading-[27px] font-extrabold tracking-[-0.3px] break-words">{label}</div>
          <div className="mt-1.5 line-clamp-2 text-[16px] leading-[1.2] font-semibold break-words">{pc ? `Keep holding · ${pc}` : "Keep holding"}</div>
          <div className="mt-1 text-[15px] leading-[1.2] font-medium text-sub">Let go to cancel</div>
        </div>
      </div>
    </div>
  );
}
