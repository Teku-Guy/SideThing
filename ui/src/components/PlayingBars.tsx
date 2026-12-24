/** The bars' colour: the look's accent, or its done colour. */
const FILLS = { acc: "bg-acc", ok: "bg-ok" } as const;

/** How high each bar stands while the music plays, in the 14 px box. They move in motion.css. */
const HEIGHTS = ["h-[6px]", "h-[9px]", "h-[13px]"] as const;

/**
 * Three small bars that mean "this is the one playing". Decoration: hidden from screen readers.
 * With `playing` false they lie low and even, and do not move.
 */
export function PlayingBars({
  className = "",
  fill = "acc",
  playing = true,
}: {
  className?: string;
  /** The colour of the bars. Defaults to the look's accent, which keeps every older call as it was. */
  fill?: keyof typeof FILLS;
  playing?: boolean;
}) {
  return (
    <span aria-hidden="true" data-playing-bars={playing || undefined} className={`flex h-[14px] items-end gap-[2px] ${className}`}>
      {HEIGHTS.map((height) => (
        <i key={height} className={`w-[3px] origin-bottom rounded-[1px] ${playing ? height : "h-[4px]"} ${FILLS[fill]}`} />
      ))}
    </span>
  );
}
