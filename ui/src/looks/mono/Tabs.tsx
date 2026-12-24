import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

const BUTTON = "flex h-[52px] items-center justify-center active:bg-fg/15 active:text-fg";

/**
 * Mono's tabs: plain words, the current one bright and the rest quiet, and a gear at the far
 * right. While some screens have nothing to show (the PC is off), it is the ones that still work
 * that step forward, so no word drops under a readable grey.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  const colour = (screen: (typeof SCREENS)[number]) => {
    if (screen === current) return "text-fg";
    return dim.length > 0 && !dim.includes(screen) ? "text-soft" : "text-faint";
  };
  return (
    <nav className={`grid ${onSettings ? "grid-cols-[repeat(4,minmax(0,1fr))_72px]" : "grid-cols-4"}`} aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`${BUTTON} text-[15px] font-medium whitespace-nowrap ${colour(screen)}`}
        >
          {SCREEN_NAMES[screen]}
        </button>
      ))}
      {onSettings && (
        <button type="button" aria-label="Settings" onClick={onSettings} className={`${BUTTON} text-[22px] text-faint`}>
          <Icon name="settings" />
        </button>
      )}
    </nav>
  );
}
