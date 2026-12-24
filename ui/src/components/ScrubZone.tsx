import type { Focus } from "../focus";
import type { Actions } from "../state/actions";

/**
 * What makes the track bar tappable without changing how a screen looks: a see-through button
 * over the bar and its times, and, while the dial scrubs, the words that say so. Put it inside a
 * `relative` element beside the bar, such as the row of times, and never inside the bar itself.
 * It takes no room of its own.
 *
 * `className` says how far the button reaches from that element: at least 48 px high, over the
 * bar and the times, and over no other control. `hint` places the words. Without it they stand
 * just above the right end of a bar that has its times right under it, clear of the bar's handle.
 */
export function ScrubZone({
  actions,
  focus,
  className,
  hint = "right-0 -top-10",
}: {
  actions: Pick<Actions, "scrubStart">;
  focus?: Focus;
  className: string;
  /** Where the words go, or null for a second zone that leaves them to the first. */
  hint?: string | null;
}) {
  const scrubbing = focus?.scrubbing === true;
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
        aria-label="Scrub with the dial"
        aria-pressed={scrubbing}
        onClick={() => actions.scrubStart()}
        className={`absolute z-[1] outline-none ${className}`}
      />
    </>
  );
}
