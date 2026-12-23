/** The line and its fill, by the colour a look wants for it. */
const FILLS = { acc: "text-acc", warn: "text-warn", ok: "text-ok", spark: "text-spark" } as const;

/**
 * A small line chart of a history, oldest first, drawn under a figure: the line itself and a
 * light fill down to the bottom edge. It stretches to whatever box it is given, and says
 * nothing to a screen reader, because the number it describes is on the screen as text too.
 */
export function Sparkline({
  history,
  fill = "acc",
  className = "",
}: {
  history: number[];
  /** The line and its fill: the look's accent, its warning colour for a hot reading,
   *  its done colour, or its sparkline colour, for a line drawn for its own sake rather
   *  than under a figure. The accent is the default, so older calls do not change. */
  fill?: keyof typeof FILLS;
  className?: string;
}) {
  // Readings that are missing or not numbers are left out, so a short or broken history still
  // draws what it has. The scale is a fixed 0..100 rather than the high and low of the series:
  // every history here is a percentage, so a quiet machine has to read as a flat line, not as a
  // full-height one. One reading is not a line, so fewer than two draws an empty box of the same
  // size, and the card keeps its height.
  const values = (Array.isArray(history) ? history : [])
    .filter((value) => Number.isFinite(value))
    .map((value) => Math.max(0, Math.min(100, value)));
  const step = values.length > 1 ? 100 / (values.length - 1) : 0;
  // The box is 100 wide and 60 tall and the container stretches it. 0 sits a hair above the
  // bottom edge and 100 a hair below the top, so the line is never half cut off.
  const line = values
    .map((value, index) => `${(index * step).toFixed(1)},${(59 - value * 0.58).toFixed(1)}`)
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 60"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`${FILLS[fill]} ${className}`}
    >
      {values.length >= 2 && (
        <>
        <polygon points={`0,60 ${line} 100,60`} fill="currentColor" opacity=".14" />
        <polyline
          points={line}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        </>
      )}
    </svg>
  );
}
