/** The bars' colour: the look's accent, or its done colour. */
const FILLS = { acc: "bg-acc", ok: "bg-ok" } as const;

/** Three small bars that mean "this is the one playing". Decoration: hidden from screen readers. */
export function PlayingBars({
  className = "",
  fill = "acc",
}: {
  className?: string;
  /** The colour of the bars. Defaults to the look's accent, which keeps every older call as it was. */
  fill?: keyof typeof FILLS;
}) {
  return (
    <span aria-hidden="true" className={`flex h-[14px] items-end gap-[2px] ${className}`}>
      <i className={`h-[9px] w-[3px] rounded-[1px] ${FILLS[fill]}`} />
      <i className={`h-[9px] w-[3px] rounded-[1px] ${FILLS[fill]}`} />
      <i className={`h-[9px] w-[3px] rounded-[1px] ${FILLS[fill]}`} />
    </span>
  );
}
