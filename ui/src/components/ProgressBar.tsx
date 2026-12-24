/** The filled part of a bar, by the colour a look wants for it. */
const FILLS = { fg: "bg-fg", acc: "bg-acc", warn: "bg-warn", ok: "bg-ok", hot: "bg-hot-bar" } as const;

/**
 * A share of a line, from 0 to 1: the track bar with its knob, and the volume bar.
 * `knob` puts the round handle at the end of the filled part, as the track bar does.
 * `hairline` draws the quiet way: 2 px high, square ends, the empty part in `track`,
 * and a small handle with no shadow. Off by default, which keeps the roomy bar.
 * `head` draws the wide one a look runs across the whole screen: 6 px high, square ends,
 * and the filled part rounded only at its right end. Off by default, which keeps the roomy bar.
 * `stat` draws the short reading bar under a Stats row: 6 px high, round ends, the empty
 * part in `track`. Off by default, which keeps today's bars.
 * `thick` draws the glass-bar way: 8 px high, round ends, the empty part in `chip` with a
 * line of shade inside. Off by default, which keeps today's bars.
 * `knob="big"` draws the chunky 20 px handle instead: its face is the look's
 * `--st-track-knob` image and its whole shadow is `shadow-track-knob`. A plain `knob` keeps
 * today's small one.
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
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share)}
      className={`relative ${track} ${className}`}
    >
      <div
        className={`absolute inset-y-0 left-0 ${filled} ${FILLS[fill]}`}
        style={{ width: `${share}%` }}
      >
        {knob === "big" ? (
          <span
            className="absolute -right-2.5 top-1/2 size-5 -translate-y-1/2 rounded-full shadow-track-knob"
            style={{ backgroundImage: "var(--st-track-knob)" }}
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
