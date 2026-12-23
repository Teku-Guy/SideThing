/** Stands in for a screen that has no ticket done yet. */
export function Placeholder({ name }: { name: string }) {
  return (
    <div className="grid h-full place-items-center">
      <div className="rounded-look border border-line bg-surface px-8 py-6 text-center">
        <div className="text-[14px] font-bold tracking-[1.6px] text-acc uppercase">Not built yet</div>
        <div className="mt-1 text-[28px] font-extrabold tracking-tight">{name}</div>
      </div>
    </div>
  );
}
