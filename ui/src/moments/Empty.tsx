import type { ReactNode } from "react";

/**
 * What a screen shows when it has nothing to show: nothing playing, no tiles. One layout for
 * every look, from the shared tokens. `art` is the buddy, when the settings have one showing.
 * These screens were not in the approved mock-ups: they are a first design, to be looked at.
 */
export function Empty({ title, line, art }: { title: string; line: string; art?: ReactNode }) {
  return (
    <div role="status" className="absolute inset-0 flex items-center justify-center gap-7 px-10">
      {art}
      <div className="min-w-0 max-w-[440px]">
        <div className="text-[40px] leading-[1.05] font-extrabold tracking-[-1px]">{title}</div>
        <div className="mt-2 text-[18px] font-medium text-sub">{line}</div>
      </div>
    </div>
  );
}
