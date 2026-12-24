import type { CSSProperties } from "react";
import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/**
 * Liquid's tabs: one bar of glass, and a white drop that sits under the current tab and slides
 * to the next one.
 */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  const at = SCREENS.indexOf(current);
  return (
    <nav aria-label="Screens" className="lg mx-3.5 mt-[7px] grid h-[42px] grid-cols-4 rounded-[21px] p-1">
      <i aria-hidden="true" className="lg-drop" style={{ "--i": at } as CSSProperties} />
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          // The bar is 42 px high as drawn; the button reaches past it above and below, so the
          // touch target is 52 px without changing how it looks.
          className={`relative flex items-center justify-center rounded-[17px] text-[15px] font-semibold whitespace-nowrap before:absolute before:inset-x-0 before:-inset-y-[9px] before:content-[''] ${
            screen === current ? "text-ink" : "text-(--st-tab-text) [text-shadow:var(--st-tab-shadow)]"
          }${dim.includes(screen) ? " opacity-[0.32]" : ""}`}
        >
          {SCREEN_NAMES[screen]}
        </button>
      ))}
    </nav>
  );
}
