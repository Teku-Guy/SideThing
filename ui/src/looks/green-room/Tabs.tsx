import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/**
 * The four tabs under the Car Thing's four top buttons. Keys 1 to 4 stand in for the buttons.
 * The gear stands in the free end of the last tab, which gives up that much on its right and
 * keeps its pill in the middle, under its button.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  return (
    <nav className="relative grid grid-cols-4 pt-1" aria-label="Screens">
      {SCREENS.map((screen, index) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`group flex h-12 items-center justify-center pt-0.5 whitespace-nowrap ${onSettings && index === SCREENS.length - 1 ? "mr-14 pl-14" : ""}`}
        >
          <span
            className={`inline-flex h-[34px] items-center rounded-full px-[18px] text-[15px] font-semibold ${
              screen === current ? "bg-acc text-ink group-active:opacity-75" : "bg-chip text-fg group-active:bg-fg/25"
            }${dim.includes(screen) ? " opacity-70" : ""}`}
          >
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
      {onSettings && (
        <button
          type="button"
          aria-label="Settings"
          onClick={onSettings}
          className="group absolute top-1 right-0 grid h-12 w-14 place-items-center pt-0.5 text-[20px]"
        >
          <span className="grid size-[34px] place-items-center rounded-full bg-chip group-active:bg-fg/25">
            <Icon name="settings" />
          </span>
        </button>
      )}
    </nav>
  );
}
