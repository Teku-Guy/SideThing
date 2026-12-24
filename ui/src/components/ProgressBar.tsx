/** The filled part of a bar, by the colour a look wants for it. */
const FILLS = { fg: "bg-fg", acc: "bg-acc", warn: "bg-warn", ok: "bg-ok", hot: "bg-hot-bar" } as const;

/**
 * A share of a line, from 0 to 1: the track bar with its knob, and the volume bar.
 * `knob` puts the round handle at the end of the filled part, as the track bar does.
 * `hairline` draws the quiet way: 2 px high, square ends, the empty part in `track`,
 * and a small handle with no shadow. Off by default, which keeps the roomy bar.
 * `head` draws the wide one a look runs across the whole screen: 6 px high, square ends,
 * the filled part rounded only at its right end, and a small glowing dot there,
 * which takes the place of a plain `knob`. Off by default, which keeps the roomy bar.
 * `stat` draws the short reading bar under a Stats row: 6 px high, round ends, the empty
 * part in `track`. Off by default, which keeps today's bars.
 * `thick` draws the glass-bar way: 8 px high, round ends, the empty part in `chip` with a
 * line of shade inside. Off by default, which keeps today's bars.
 * `knob="big"` draws the chunky 20 px handle instead: its face is the look's
 * `--st-track-knob` image and its whole shadow is `shadow-track-knob`. A plain `knob` keeps
 * today's small one.
 * `selected` is the track bar while the dial scrubs it: the bar grows, its filled part takes the
 * accent, and the handle is a big accent one with a ring. It grows over the space around it, so
 * nothing on the screen moves. Off by default, which keeps today's bars.
 */
export function ProgressBar({
  value,
  label,
  knob = false,
  fill = "fg",
  hairline = false,
  head = false,
  stat = false,
  thick = false,
  selected = false,
  className = "",
}: {
  value: number;
  /** What the bar measures, read out by a screen reader. */
  label: string;
  knob?: boolean | "big";
  /** The filled part: the text colour, the look's accent, its warning colour, its done colour,
   *  or the colour it gives a bar whose reading has run hot. */
  fill?: keyof typeof FILLS;
  hairline?: boolean;
  head?: boolean;
  /** The short Stats bar: 6 px high, round ends, the empty part in `track`. */
  stat?: boolean;
  /** The glass-bar track: 8 px high, round ends, the empty part in `chip` with a shade line. */
  thick?: boolean;
  /** The dial is scrubbing this bar. */
  selected?: boolean;
  className?: string;
}) {
  const share = Number.isFinite(value) ? Math.round(Math.max(0, Math.min(1, value)) * 10000) / 100 : 0;
  const track = head
    ? "h-[6px] rounded-none bg-fg/20"
    : stat
      ? "h-[6px] rounded-full bg-track"
      : hairline
        ? "h-[2px] rounded-none bg-track"
        : thick
          ? "h-[8px] rounded-[4px] bg-chip shadow-[inset_0_1px_2px_black] shadow-shade/20"
          : "h-1 rounded-[2px] bg-fg/20";
  const filled = head
    ? "rounded-l-none rounded-r-[3px]"
    : thick
      ? "rounded-[4px]"
      : stat
        ? "rounded-full"
        : hairline
          ? "rounded-none"
          : "rounded-[2px]";
  // The bar keeps its own height, so nothing moves, and draws a taller one over it.
  const height = head || stat ? "h-[6px]" : hairline ? "h-[2px]" : thick ? "h-[8px]" : "h-1";
  // Up only for `head`, which lies on the bottom edge of the screen.
  const grown = head ? "-top-1.5 bottom-0 rounded-r-[4px]" : thick ? "-inset-y-0.5 rounded-full" : hairline ? "-inset-y-1 rounded-full" : "-inset-y-[3px] rounded-full";
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share)}
      className={`relative ${selected ? height : track} ${className}`}
    >
      {selected && <span className={`absolute inset-x-0 bg-fg/25 ${grown}`} />}
      <div
        className={`absolute left-0 ${selected ? `${grown} bg-acc` : `inset-y-0 ${filled} ${FILLS[fill]}`}`}
        style={{ width: `${share}%` }}
      >
        {selected ? (
          // A bar on the edge of the screen has no room for a round handle, so it gets a tall one.
          <span
            className={`absolute bg-acc ring-acc/35 ${
              head ? "-top-2 bottom-0 -right-1 w-2 rounded-t-[4px] ring-3" : "top-1/2 -right-2.5 size-5 -translate-y-1/2 rounded-full ring-4"
            }`}
          />
        ) : knob === "big" ? (
          <span
            className="absolute -right-2.5 top-1/2 size-5 -translate-y-1/2 rounded-full shadow-track-knob"
            style={{ backgroundImage: "var(--st-track-knob)" }}
          />
        ) : head ? (
          <span
            data-head-glow
            className="absolute -top-[5px] -right-0.5 size-4 rounded-full"
            style={{
              backgroundImage:
                "radial-gradient(circle, color-mix(in srgb, var(--st-acc) 35%, white) 0 22%, color-mix(in srgb, var(--st-acc) 55%, transparent) 30%, transparent 70%)",
            }}
          />
        ) : knob ? (
          <span
            className={`absolute top-1/2 -translate-y-1/2 rounded-full bg-fg ${
              hairline ? "-right-[5px] size-[10px]" : "-right-1.5 size-3 shadow-[0_1px_4px_black] shadow-shade/50"
            }`}
          />
        ) : null}
      </div>
    </div>
  );
}
