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
  /** The line and its fill: the look's accent, or its warning colour for a hot reading. */
  fill?: "acc" | "warn";
  className?: string;
}) {
  // Readings that are missing or not numbers are left out, so a short or broken history still
  // draws what it has. The scale is a fixed 0..100 rather than the high and low of the series:
  // every history here is a percentage, so a quiet machine has to read as a flat line, not as a
  // full-height one. One reading is not a line, so fewer than two draws nothing.
  const values = (Array.isArray(history) ? history : [])
    .filter((value) => Number.isFinite(value))
    .map((value) => Math.max(0, Math.min(100, value)));
  if (values.length < 2) return null;
  const step = 100 / (values.length - 1);
  // The box is 100 wide and 60 tall and the container stretches it, so 0 sits on the bottom edge
  // and 100 on the top one.
  const line = values
    .map((value, index) => `${(index * step).toFixed(1)},${(60 - value * 0.6).toFixed(1)}`)
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 60"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`${fill === "warn" ? "text-warn" : "text-acc"} ${className}`}
    >
      <polygon points={`0,60 ${line} 100,60`} fill="currentColor" opacity=".14" />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
