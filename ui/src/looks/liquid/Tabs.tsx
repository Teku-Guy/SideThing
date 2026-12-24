import type { CSSProperties } from "react";
import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/**
 * The bar is 42 px high as drawn; its buttons reach up to the edge of the screen and down to where
 * the screen under it begins, so the touch target is 51 px without changing how it looks.
 */
const REACH = "relative before:absolute before:inset-x-0 before:-top-3 before:-bottom-[5px] before:content-['']";

/**
 * Liquid's tabs: one bar of glass, and a white drop that sits under the current tab and slides
 * to the next one. With `onSettings` the bar ends in a gear.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  const at = SCREENS.indexOf(current);
  return (
    <nav
      aria-label="Screens"
      className="lg lg-small lg-blur mx-3.5 mt-[9px] grid h-[42px] grid-cols-[repeat(4,minmax(0,1fr))_var(--gear)] rounded-[21px] p-1"
      style={{ "--gear": onSettings ? "52px" : "0px" } as CSSProperties}
    >
      <i aria-hidden="true" className="lg-drop" style={{ "--i": at } as CSSProperties} />
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`${REACH} flex items-center justify-center rounded-[17px] text-[15px] font-semibold whitespace-nowrap ${
            screen === current ? "text-ink" : "text-(--st-tab-text) [text-shadow:var(--st-tab-shadow)]"
          }${dim.includes(screen) ? " opacity-75" : ""}`}
        >
          {SCREEN_NAMES[screen]}
        </button>
      ))}
      {onSettings && (
        <button type="button" aria-label="Settings" onClick={onSettings} className={`${REACH} grid place-items-center rounded-[17px] text-[22px] text-(--st-tab-text)`}>
          <Icon name="settings" />
        </button>
      )}
    </nav>
  );
}
