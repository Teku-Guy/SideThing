import type { ReactNode } from "react";

/**
 * Where the middle of the device's dial is, in the screen's own pixels: 110 px past the right edge
 * and 150 px down. Measured on a front photo of the device, on which the screen is 608 px wide and
 * the dial's middle is 693 px right of the screen's left edge and 114 px below its top. The dial is
 * about 155 px from middle to rim, so a ring is first seen as it leaves the dial.
 */
const DIAL_AT = "top-[150px] left-[910px]";

/** The three rings, from the inside out. */
const RINGS = ["size-[300px]", "size-[420px]", "size-[540px]"];

/**
 * The full-screen notice of the timer, drawn for a glance from across the room: `TurnNotice` and
 * `SummaryNotice` fill it. A tap anywhere closes it, and so do the dial and Back (focus.ts).
 * A look colours it with `--st-done-bg` and `--st-done-fg`; left alone they are its accent.
 * `art` is a large buddy, about 210 px, drawn in the middle of the rings. With it the headline
 * takes two lines, so that neither the buddy nor a ring crosses the words. Without it the rings
 * sit further off the right edge and the headline has one line.
 * `says` is what the buddy says about it, in a bubble over its head. Without `art` it is not drawn.
 * `calm` leaves the rings still. How it arrives and the rings' ripple (`data-ripple`) are in styles/motion.css.
 * `alarm` is for something that ended while nobody may have been looking, a countdown: the screen
 * flashes a few times as it arrives, and for a minute rings go out one after another from where the
 * device's dial is, beside the screen and above its middle, as if the dial had rung. The device
 * has no speaker, so this is all that calls for attention: after the first flashes the screen keeps
 * glowing in one bright colour after another, and each ring has its own. The still rings are left
 * out then: only what moves is drawn.
 * `moment` marks the root (`data-moment`), for the colours a buddy takes on this screen (mascots.css).
 */
export function FullNotice({
  moment,
  label,
  caption,
  headline,
  children,
  hint,
  onDismiss,
  art,
  says,
  calm = false,
  alarm = false,
}: {
  moment: "turn" | "summary";
  /** All of it in one sentence, for a screen reader. */
  label: string;
  caption: string;
  headline: string;
  /** The lines under the headline. */
  children: ReactNode;
  hint: string;
  onDismiss: () => void;
  art?: ReactNode;
  says?: string | null;
  calm?: boolean;
  alarm?: boolean;
}) {
  // On one line the longer headlines are set smaller, to end before the outermost ring.
  const size = art
    ? "max-w-[370px] text-[92px] leading-[0.98]"
    : `leading-[1.05] whitespace-nowrap ${headline.length > 10 ? "text-[84px]" : "text-[98px]"}`;
  return (
    <div data-moment={moment} onClick={onDismiss} className="absolute inset-0 z-[32] overflow-hidden bg-done-bg text-done-fg">
      <p role="status" className="sr-only">
        {label}
      </p>
      {/* A point the rings and the buddy are centred on. */}
      {alarm && <i aria-hidden="true" data-alarm-flash className="pointer-events-none absolute inset-0 bg-done-fg opacity-0" />}
      {alarm && [1, 2, 3].map((hue) => <i key={hue} aria-hidden="true" data-alarm-glow={hue} className="pointer-events-none absolute inset-0 opacity-0" />)}
      {/* The dial is right of the screen, a little above its middle. The rings that go out are one size, and only their scale moves. */}
      {alarm && (
        <div aria-hidden="true" data-alarm-rings className={`pointer-events-none absolute ${DIAL_AT}`}>
          {[0, 1, 2].map((ring) => (
            <i key={ring} data-ring-out className="absolute top-0 left-0 size-[720px] -translate-1/2 rounded-full border-[6px] border-done-fg opacity-0" />
          ))}
        </div>
      )}
      <div aria-hidden="true" className={`pointer-events-none absolute top-1/2 ${art ? "left-[685px]" : "left-[860px]"}`}>
        {!alarm && RINGS.map((ring) => (
          <i key={ring} data-ripple={calm ? undefined : true} className={`absolute top-0 left-0 ${ring} -translate-1/2 rounded-full border-[3px] border-done-fg opacity-25`} />
        ))}
        {art && <div className="absolute top-0 left-0 grid size-[210px] -translate-1/2 place-items-center">{art}</div>}
        {/* No wider than the buddy, so it stays on the screen and off the headline. */}
        {art && says && (
          <div data-done-says className="absolute bottom-[108px] left-0 -translate-x-1/2">
            <i className="absolute -bottom-1.5 left-1/2 size-4 -translate-x-1/2 rotate-45 bg-done-fg" />
            <div className="relative w-max max-w-[210px] truncate rounded-[18px] bg-done-fg px-4 py-2 text-[20px] leading-[1.2] font-bold text-done-bg">{says}</div>
          </div>
        )}
      </div>
      {/* `leading-[normal]`: with the page's 1.5 the column would grow and its ends drift. */}
      <div aria-hidden="true" data-done-words className="absolute top-1/2 left-11 -translate-y-1/2 leading-[normal]">
        <div className="text-[18px] font-bold tracking-[1.6px] uppercase">{caption}</div>
        <div className={`font-display tracking-[-4px] ${size}`}>{headline}</div>
        {children}
        <div className="mt-6 text-[16px] font-semibold">{hint}</div>
      </div>
    </div>
  );
}
