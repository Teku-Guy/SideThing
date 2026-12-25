import { useEffect, useRef, type PointerEvent } from "react";
import { isLive } from "../data/media";
import type { Focus } from "../focus";
import type { Actions } from "../state/actions";
import { shareAlong } from "./scrub";

/** The track bar this zone lies over: the nearest one, going outwards from the zone. */
function barNear(zone: Element): Element | null {
  for (let around = zone.parentElement; around; around = around.parentElement) {
    const bar = around.querySelector('[role="progressbar"][aria-label="Track position"]');
    if (bar) return bar;
  }
  return null;
}

/** True when the finger is on something the zone lies over but must leave alone, such as the volume. */
function leftAlone(x: number, y: number): boolean {
  return document.elementsFromPoint(x, y).some((element) => element.closest("[data-not-scrub]") !== null);
}

/**
 * What makes the track bar work under a finger without changing how a screen looks: a see-through
 * button over the bar and its times, and, while the dial scrubs, the words that say so. Put it
 * inside a `relative` element beside the bar, such as the row of times, and never inside the bar
 * itself. It takes no room of its own.
 *
 * With `positionSec` and `durationSec`, a tap goes to that place in the track and a drag moves
 * through it, and both hand the dial the track as well. A length of 0 (a live stream, or no track)
 * makes the zone do nothing. Without the two props a tap only hands the dial the track.
 *
 * The bar is found by its label, "Track position". `className` says how far the button reaches
 * from its element: at least 48 px high, over the bar and the times. If it also reaches over
 * something else, such as the volume, put `data-not-scrub` on that. A swipe between screens never
 * starts here (`data-no-swipe`). `hint` places the words. Without it they stand in the
 * middle of the element, which is between the two times when that is the row of times under the bar.
 */
export function ScrubZone({
  actions,
  focus,
  className,
  hint = "inset-0 flex items-center justify-center",
  positionSec,
  durationSec,
}: {
  actions: Pick<Actions, "scrubStart"> & Partial<Pick<Actions, "seekBy">>;
  focus?: Focus;
  className: string;
  /** Where the words go, or null for a second zone, over a time: that one never seeks, it only hands the dial the track. */
  hint?: string | null;
  /** Where the track is now, in seconds. */
  positionSec?: number;
  /** How long the track is, in seconds. */
  durationSec?: number;
}) {
  const scrubbing = focus?.scrubbing === true;
  const dead = durationSec !== undefined && isLive({ durationSec });
  const seeks = !dead && hint !== null && positionSec !== undefined && durationSec !== undefined && actions.seekBy !== undefined;

  // Where the track is as far as this zone knows. Several moves can arrive before a redraw, and
  // each must count from where the one before it went.
  const at = useRef(0);
  useEffect(() => {
    at.current = Number.isFinite(positionSec) ? positionSec! : 0;
  }, [positionSec]);
  /** The finger that is dragging, and the length of the track it began on. */
  const drag = useRef<{ id: number; length: number } | null>(null);
  /** The press began on something to be left alone, so the click it ends in is nothing either. */
  const ignored = useRef(false);

  const seekTo = (event: PointerEvent<HTMLButtonElement>) => {
    const bar = barNear(event.currentTarget);
    const share = bar && shareAlong(event.clientX, bar.getBoundingClientRect());
    if (share === null || durationSec === undefined) return;
    const target = share * durationSec;
    const delta = target - at.current;
    at.current = target;
    if (delta !== 0) actions.seekBy?.(delta);
    // Every move, so the dial's time to rest starts over.
    actions.scrubStart();
  };

  return (
    <>
      {scrubbing && hint !== null && (
        <span role="status" className={`pointer-events-none absolute text-[14px] leading-[1.2] font-bold whitespace-nowrap text-acc ${hint}`}>
          Turn to scrub
        </span>
      )}
      {/* The bar itself shows that it is selected, so the button needs no outline of its own.
          It lies over the bar even where the bar is drawn after it. */}
      <button
        type="button"
        data-no-swipe
        aria-label="Scrub with the dial"
        aria-pressed={scrubbing}
        aria-disabled={dead || undefined}
        onPointerDown={(event) => {
          ignored.current = dead || leftAlone(event.clientX, event.clientY);
          if (ignored.current || !seeks || event.button !== 0 || drag.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, length: durationSec };
          seekTo(event);
        }}
        onPointerMove={(event) => {
          if (drag.current?.id !== event.pointerId) return;
          // The next track came on under the finger: that one is not to be moved.
          if (!seeks || drag.current.length !== durationSec) drag.current = null;
          else seekTo(event);
        }}
        onPointerUp={(event) => {
          if (drag.current?.id === event.pointerId) drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onClick={(event) => {
          // A click with no finger behind it (detail 0) comes from a keyboard or a screen reader.
          if (!dead && (event.detail === 0 || !ignored.current)) actions.scrubStart();
        }}
        className={`absolute z-[1] touch-none outline-none ${className}`}
      />
    </>
  );
}
