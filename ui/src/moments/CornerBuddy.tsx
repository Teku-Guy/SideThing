import type { MascotState } from "../mascots/engine";
import type { MascotId } from "../mascots/families";
import { Mascot } from "../mascots/Mascot";
import { useBuddyPlace } from "./useBuddyPlace";

const SIZE = 76;
/** Further from the left edge than this, a line of any length fits to the buddy's left. */
const LINE_ROOM = 270;

/**
 * The buddy on the four screens, when Buddies is On. A screen says where it stands by marking an
 * element with `data-buddy-spot` (see mascots/spot.ts and SPEC.md). On a screen that marks
 * nothing it sits in the bottom right corner, moved by --st-buddy-right and --st-buddy-bottom
 * (the gap from each edge) where that corner is taken, or taken off with --st-buddy-display:
 * none. Those choices are in styles/buddy.css.
 *
 * The outer element carries the place and slides from one to the next; the mascot inside it has
 * its own movement. Only the mascot takes a tap (`onPet`), never the space around it.
 *
 * `says` is a short line in a bubble beside it, for a moment worth a glance. `hop` makes it
 * jump once, when it wakes or is tapped. `lean` tips it the way the dial is turning.
 */
export function CornerBuddy({
  kind,
  mood,
  still,
  says,
  hop = false,
  lean,
  onPet,
}: {
  kind: MascotId;
  mood: MascotState;
  still: boolean;
  says?: string | null;
  hop?: boolean;
  lean?: "left" | "right";
  onPet?: () => void;
}) {
  const place = useBuddyPlace(SIZE);
  // Not drawn until it has a place, so it appears there and does not slide in from the corner of
  // the stage. With less motion asked for, app.css turns the slide off.
  if (!place) return null;
  return (
    <div
      data-buddy
      data-hop={hop || undefined}
      data-lean={lean}
      className="pointer-events-none absolute top-0 left-0 z-[5]"
      style={{
        width: SIZE,
        height: SIZE,
        transform: `translate(${place.x}px, ${place.y}px)`,
        transition: still ? undefined : "transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)",
      }}
    >
      {says ? (
        <div
          role="status"
          className={`absolute bottom-7 w-max max-w-[260px] truncate rounded-look bg-fg px-3 py-1.5 text-[15px] font-bold text-bk ${place.x > LINE_ROOM ? "right-full mr-1.5" : "left-full ml-1.5"}`}
        >
          {says}
        </div>
      ) : null}
      {/* Without `onPet` the buddy takes no taps at all: on the Deck it may stand on a tile. */}
      <button type="button" aria-label="Buddy" tabIndex={onPet ? 0 : -1} onClick={onPet} className={`flex size-full ${onPet ? "pointer-events-auto" : "pointer-events-none"}`}>
        <Mascot kind={kind} state={mood} size={SIZE} still={still} antics />
      </button>
    </div>
  );
}
