import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/**
 * Car Mode's tabs: plain words, the current one bright with a short green bar under it. The bar
 * is under the word, not on the edge of the screen, because the timer frame runs along the edge.
 * The gear stands in the corner. The last tab gives up its right end to it and is padded as much
 * on the left, so the four words stay evenly spread with the gear or without it.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  const last = SCREENS[SCREENS.length - 1];
  return (
    <nav className="relative grid grid-cols-4 px-4" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`flex h-[52px] items-center justify-center rounded-[10px] text-[18px] font-semibold whitespace-nowrap active:bg-chip active:text-fg ${
            screen === current ? "text-fg" : "text-faint"
          }${onSettings && screen === last ? " mr-10 pl-10" : ""}`}
        >
          <span className={`relative ${dim.includes(screen) ? "opacity-60" : ""}`}>
            {SCREEN_NAMES[screen]}
            {screen === current && <i className="absolute -bottom-[7px] left-1/2 -ml-[18px] h-[4px] w-9 rounded-full bg-acc" />}
          </span>
        </button>
      ))}
      {onSettings && (
        <button
          type="button"
          aria-label="Settings"
          onClick={onSettings}
          className="absolute top-0 right-1 grid size-[52px] place-items-center rounded-[10px] text-[24px] text-faint active:bg-chip active:text-fg"
        >
          <Icon name="settings" />
        </button>
      )}
    </nav>
  );
}
