import { useLayoutEffect, useRef, useState } from "react";
import { STAGE_W } from "../components/Stage";
import type { MascotState } from "../mascots/engine";
import type { MascotId } from "../mascots/families";
import type { Variant } from "../mascots/flipbook";
import { Mascot } from "../mascots/Mascot";
import { useTalkingMood } from "../mascots/useTalkingMood";
import { clearOf, type Box } from "./aboveOverlay";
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
 * `says` is a short line in a bubble beside it, for a moment worth a glance. It never talks in
 * its sleep: a napping buddy is awake while it speaks. `hop` makes it jump once, each time it
 * turns true or its count changes. `variant` is a different way to show the mood (see Mascot). `lean` tips it the way the dial is turning.
 *
 * `under` names the overlay that is up, the volume or a hold. The buddy then comes out on top of
 * its dark layer, so its lean or its worried face shows, but only where it covers nothing the
 * overlay shows (the elements marked `data-overlay-box`, and the volume arc).
 */
export function CornerBuddy({
  kind,
  mood,
  variant,
  still,
  says,
  hop = false,
  lean,
  under,
  onPet,
}: {
  kind: MascotId;
  mood: MascotState;
  variant?: Variant;
  still: boolean;
  says?: string | null;
  hop?: boolean | number;
  lean?: "left" | "right";
  under?: "volume" | "hold";
  onPet?: () => void;
}) {
  const place = useBuddyPlace(SIZE);
  const shown = useTalkingMood(mood, says);
  const bubble = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(false);
  // On purpose without a list of dependencies: the overlay's words change width as the dial turns.
  // It redraws only when the answer changes, so it cannot set itself off again.
  useLayoutEffect(() => {
    const stage = document.querySelector<HTMLElement>("[data-stage]");
    if (!under || !place || !stage) {
      setAbove(false);
      return;
    }
    const from = stage.getBoundingClientRect();
    const scale = from.width / STAGE_W;
    const boxOf = (element: Element): Box => {
      const rect = element.getBoundingClientRect();
      return { x: (rect.left - from.left) / scale, y: (rect.top - from.top) / scale, width: rect.width / scale, height: rect.height / scale };
    };
    // The place it belongs at, not where it is measured: it may still be sliding there.
    const mine: Box[] = [{ ...place, width: SIZE, height: SIZE }];
    if (bubble.current) mine.push(boxOf(bubble.current));
    setAbove(clearOf(mine, [...stage.querySelectorAll("[data-overlay-box]")].map(boxOf), under === "volume"));
  });
  // Not drawn until it has a place, so it appears there and does not slide in from the corner of
  // the stage. With less motion asked for, app.css turns the slide off.
  if (!place) return null;
  return (
    <div
      data-buddy
      data-lean={lean}
      className={`pointer-events-none absolute top-0 left-0 ${above ? "z-[21]" : "z-[5]"}`}
      style={{
        width: SIZE,
        height: SIZE,
        transform: `translate(${place.x}px, ${place.y}px)`,
        transition: still ? undefined : "transform 0.5s cubic-bezier(0.16, 1, 0.3, 1)",
      }}
    >
      {says ? (
        <div
          ref={bubble}
          role="status"
          className={`absolute bottom-7 w-max max-w-[260px] truncate rounded-look bg-fg px-3 py-1.5 text-[15px] font-bold text-bk ${place.x > LINE_ROOM ? "right-full mr-1.5" : "left-full ml-1.5"}`}
        >
          {says}
        </div>
      ) : null}
      {/* Without `onPet` the buddy takes no taps at all: on the Deck it may stand on a tile. */}
      <button type="button" aria-label="Buddy" tabIndex={onPet ? 0 : -1} onClick={onPet} className={`flex size-full ${onPet ? "pointer-events-auto" : "pointer-events-none"}`}>
        {/* A walk goes toward the middle of the stage, never off its edge. */}
        <Mascot kind={kind} state={shown} variant={variant} size={SIZE} still={still} antics={!says} hop={hop} towards={place.x + SIZE / 2 > STAGE_W / 2 ? "left" : "right"} />
      </button>
    </div>
  );
}
