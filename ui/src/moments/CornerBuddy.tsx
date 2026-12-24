import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { STAGE_H, STAGE_W } from "../components/Stage";
import type { MascotState } from "../mascots/engine";
import type { MascotId } from "../mascots/families";
import type { Variant } from "../mascots/flipbook";
import { Mascot } from "../mascots/Mascot";
import type { Cue } from "../mascots/reactions";
import { FEET, overlaySpot } from "../mascots/spot";
import { useTalkingMood } from "../mascots/useTalkingMood";
import { clearOf, type Box } from "./aboveOverlay";
import { boxesOf, measureWalk, useBuddyPlace, type BuddyPlace } from "./useBuddyPlace";

const SIZE = 76;
/** Further from the left edge than this, a line of any length fits to the buddy's left. */
const LINE_ROOM = 270;
/** The longest walk, as far as antics.css goes by itself: 45% of its size. */
const WALK = 34;
/** A tap squashes it for this long before it opens its home. */
const PRESS_MS = 150;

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
 * turns true or its count changes. `variant` is a different way to show the mood (see Mascot). `lean` tips it the way the dial is turning,
 * and its eyes go with it. `react` is what it does about something that just happened (`useReaction`).
 *
 * `under` names the overlay that is up, the volume or a hold. The buddy then comes out on top of
 * its dark layer, so its lean or its worried face shows. Where it would cover something the overlay
 * shows (the elements marked `data-overlay-box`, and the volume arc) it hops aside for as long:
 * onto the card of a hold, or beside the number of the volume.
 */
export function CornerBuddy({
  kind,
  mood,
  variant,
  still,
  says,
  hop = false,
  lean,
  react,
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
  react?: Cue;
  under?: "volume" | "hold";
  onPet?: () => void;
}) {
  const home = useBuddyPlace(SIZE);
  const shown = useTalkingMood(mood, says);
  const bubble = useRef<HTMLDivElement>(null);
  // Where it is while an overlay is up, on top of it, or null when it is not above one.
  const [aside, setAside] = useState<BuddyPlace | null>(null);
  const [pressed, setPressed] = useState(false);
  const pet = useRef(onPet);
  pet.current = onPet;
  useEffect(() => {
    if (!pressed) return;
    const timer = setTimeout(() => {
      setPressed(false);
      pet.current?.();
    }, PRESS_MS);
    return () => clearTimeout(timer);
  }, [pressed]);
  // On purpose without a list of dependencies: the overlay's words change width as the dial turns.
  // It redraws only when the answer changes, so it cannot set itself off again.
  useLayoutEffect(() => {
    const stage = document.querySelector<HTMLElement>("[data-stage]");
    const boxes = under && stage ? boxesOf(stage, "[data-overlay-box]") : [];
    // Worked out from where it would stand, not measured: it may still be sliding there. Its feet
    // may touch what it stands on.
    const fits = (at: BuddyPlace) => {
      const mine: Box[] = [{ ...at, width: SIZE, height: Math.floor(SIZE * FEET) - 1 }];
      const words = bubble.current;
      if (words) mine.push({ x: at.x > LINE_ROOM ? at.x - 6 - words.offsetWidth : at.x + SIZE + 6, y: at.y + SIZE - 28 - words.offsetHeight, width: words.offsetWidth, height: words.offsetHeight });
      return clearOf(mine, boxes, under === "volume");
    };
    const box = boxes[0];
    const beside = under && box ? overlaySpot(under, box, { width: STAGE_W, height: STAGE_H }, SIZE) : null;
    // On a screen that has no place for it, it still comes to look on at a hold.
    const next = !under ? null : home && fits(home) ? home : beside && (home || under === "hold") && fits(beside) ? beside : null;
    setAside((now) => (now?.x === next?.x && now?.y === next?.y ? now : next));
  });
  const place = aside ?? home;
  // Not drawn until it has a place, so it appears there and does not slide in from the corner of
  // the stage. With less motion asked for, app.css turns the slide off.
  if (!place) return null;
  // A walk goes toward the middle of the stage, never off its edge.
  const towards = place.x + SIZE / 2 > STAGE_W / 2 ? "left" : "right";
  return (
    <div
      data-buddy
      data-lean={lean}
      data-pressed={pressed || undefined}
      className={`pointer-events-none absolute top-0 left-0 ${aside ? "z-[21]" : "z-[5]"}`}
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
      <button type="button" aria-label="Buddy" tabIndex={onPet ? 0 : -1} onClick={onPet && (still ? onPet : () => setPressed(true))} className={`flex size-full ${onPet ? "pointer-events-auto" : "pointer-events-none"}`}>
        {/* It does not wander off while it speaks, or while it stands on an overlay. */}
        <Mascot
          kind={kind}
          state={shown}
          variant={variant}
          size={SIZE}
          still={still}
          antics={!says && !under}
          hop={hop}
          react={react}
          towards={towards}
          walkRoom={() => measureWalk(place, SIZE, towards, WALK)}
          gaze={lean}
        />
      </button>
    </div>
  );
}
