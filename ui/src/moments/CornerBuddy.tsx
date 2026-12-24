import type { MascotState } from "../mascots/engine";
import type { MascotId } from "../mascots/families";
import { Mascot } from "../mascots/Mascot";

/**
 * The buddy on the four screens, when Buddies is On: small, in the bottom right corner,
 * never in the way of a touch. A look or a screen moves it by setting --st-buddy-right and
 * --st-buddy-bottom (the gap from each edge) where that corner is taken, or takes it off a
 * screen with --st-buddy-display: none. Those choices are in styles/buddy.css.
 *
 * `says` is a short line in a bubble beside it, for a moment worth a glance. `hop` makes it
 * jump once, when it wakes.
 */
export function CornerBuddy({ kind, mood, still, says, hop = false }: { kind: MascotId; mood: MascotState; still: boolean; says?: string | null; hop?: boolean }) {
  return (
    <div
      data-buddy
      data-hop={hop || undefined}
      className="pointer-events-none absolute z-[5] flex items-end gap-1.5"
      style={{ right: "var(--st-buddy-right, 10px)", bottom: "var(--st-buddy-bottom, 8px)", display: "var(--st-buddy-display, flex)" }}
    >
      {says ? (
        <div role="status" className="mb-7 max-w-[260px] truncate rounded-look bg-fg px-3 py-1.5 text-[15px] font-bold text-bk">
          {says}
        </div>
      ) : null}
      <Mascot kind={kind} state={mood} size={76} still={still} />
    </div>
  );
}
