import type { MascotState } from "../mascots/engine";
import type { MascotId } from "../mascots/families";
import { Mascot } from "../mascots/Mascot";

/**
 * The buddy on the four screens, when Buddy shows is Always: small, in the bottom right corner,
 * never in the way of a touch. A look or a screen moves it by setting --st-buddy-right and
 * --st-buddy-bottom (the gap from each edge) where that corner is taken, or takes it off a
 * screen with --st-buddy-display: none. Those choices are in styles/buddy.css.
 */
export function CornerBuddy({ kind, mood, still }: { kind: MascotId; mood: MascotState; still: boolean }) {
  return (
    <div data-buddy className="pointer-events-none absolute z-[5]" style={{ right: "var(--st-buddy-right, 10px)", bottom: "var(--st-buddy-bottom, 8px)", display: "var(--st-buddy-display, block)" }}>
      <Mascot kind={kind} state={mood} size={76} still={still} />
    </div>
  );
}
