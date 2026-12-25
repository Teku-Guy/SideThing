import type { CSSProperties } from "react";
import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/**
 * The bar is 42 px high as drawn; its buttons reach up to the edge of the screen and down to where
 * the screen under it begins, so the touch target is 51 px without changing how it looks. To the
 * sides a tab reaches until the next one does, and the gear to the edge of the screen.
 */
const REACH = "relative before:absolute before:-top-3 before:-bottom-[5px] before:content-['']";

/**
 * Liquid's tabs: one bar of glass, and a white drop that sits under the current tab and slides
 * to the next one. With `onSettings` the bar ends in a gear.
 *
 * The four words stand under the four top buttons, whose middles are at x = 100, 300, 500 and 700:
 * a tab is 104 px wide and the next begins 200 px further on. The drop has the same width and step
 * (glass.css). The gear lies in the space after the last tab and moves none of them.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  const at = SCREENS.indexOf(current);
  return (
    <nav
      aria-label="Screens"
      className="lg lg-small lg-blur mx-3.5 mt-[9px] flex h-[42px] gap-[96px] rounded-[21px] py-1 pl-[34px]"
    >
      <i aria-hidden="true" className="lg-drop" style={{ "--i": at } as CSSProperties} />
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`${REACH} flex w-[104px] flex-none items-center justify-center before:-inset-x-[48px] rounded-[17px] text-[15px] font-semibold whitespace-nowrap ${
            screen === current ? "text-ink" : "text-(--st-tab-text) [text-shadow:var(--st-tab-shadow)]"
          }${dim.includes(screen) ? " opacity-75" : ""}`}
        >
          {SCREEN_NAMES[screen]}
        </button>
      ))}
      {onSettings && (
        <button type="button" aria-label="Settings" onClick={onSettings} className={`${REACH} -ml-[96px] grid w-[34px] flex-none place-items-center before:-left-1 before:-right-3.5 rounded-[17px] text-[22px] text-(--st-tab-text)`}>
          <Icon name="settings" />
        </button>
      )}
    </nav>
  );
}
