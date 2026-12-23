/** Three small bars that mean "this is the one playing". Decoration: hidden from screen readers. */
export function PlayingBars({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`flex h-[14px] items-end gap-[2px] ${className}`}>
      <i className="h-[9px] w-[3px] rounded-[1px] bg-acc" />
      <i className="h-[9px] w-[3px] rounded-[1px] bg-acc" />
      <i className="h-[9px] w-[3px] rounded-[1px] bg-acc" />
    </span>
  );
}
