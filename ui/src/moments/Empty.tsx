import type { ReactNode } from "react";

/**
 * What a screen shows when it has nothing to show: nothing playing, no tiles. One layout for
 * every look, on one quiet panel from the shared tokens, so the words read over a painted
 * background too. `art` is the buddy, when the settings have one showing.
 * These screens were not in the approved mock-ups: they are a first design, to be looked at.
 */
export function Empty({ title, line, art }: { title: string; line: string; art?: ReactNode }) {
  return (
    <div role="status" className="absolute inset-0 grid place-items-center">
      <div className="flex min-h-[230px] max-w-[720px] items-center gap-7 rounded-look border border-line bg-surface px-11 py-8">
        {art}
        <div className="min-w-0 max-w-[440px]">
          <div className="text-[40px] leading-[1.05] font-display tracking-[-1px]">{title}</div>
          <div className="mt-2 text-[18px] font-medium text-sub">{line}</div>
        </div>
      </div>
    </div>
  );
}
