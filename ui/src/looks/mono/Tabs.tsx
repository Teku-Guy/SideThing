import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

const BUTTON = "flex h-[52px] items-center justify-center active:bg-fg/15 active:text-fg";

/**
 * Mono's tabs: plain words under the four top buttons, the current one bright and the rest quiet.
 * The gear stands in the free end of the last tab, which gives up that much on its right and keeps
 * its word in the middle, under its button. While some screens have nothing to show (the PC is off), it is the ones that still work
 * that step forward, so no word drops under a readable grey.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  const colour = (screen: (typeof SCREENS)[number]) => {
    if (screen === current) return "text-fg";
    return dim.length > 0 && !dim.includes(screen) ? "text-soft" : "text-faint";
  };
  return (
    <nav className="relative grid grid-cols-4" aria-label="Screens">
      {SCREENS.map((screen, index) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`${BUTTON} text-[15px] font-medium whitespace-nowrap ${colour(screen)} ${onSettings && index === SCREENS.length - 1 ? "mr-14 pl-14" : ""}`}
        >
          {SCREEN_NAMES[screen]}
        </button>
      ))}
      {onSettings && (
        <button type="button" aria-label="Settings" onClick={onSettings} className={`${BUTTON} absolute top-0 right-0 w-14 text-[22px] text-faint`}>
          <Icon name="settings" />
        </button>
      )}
    </nav>
  );
}
