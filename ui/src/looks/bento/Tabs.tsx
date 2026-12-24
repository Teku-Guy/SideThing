import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/**
 * Bento's tabs: quiet words, the current one on a small raised card, and a gear at the far right
 * that opens Settings. Each word stays centred under its top button; the last tab gives up as much
 * on both sides as the gear needs. A tab whose screen needs the PC while it is off is fainter.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  return (
    <nav className="relative grid grid-cols-4 px-6 pt-1" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`group flex h-12 items-center justify-center pt-1 whitespace-nowrap ${onSettings ? "mx-1 nth-4:mx-8" : "mx-1"}`}
        >
          <span
            className={`inline-flex h-[34px] items-center rounded-[12px] px-4 text-[15px] ${
              screen === current ? "bg-tab font-semibold text-fg shadow-tab" : dim.includes(screen) ? "font-medium text-faint group-active:bg-chip" : "font-semibold text-sub group-active:bg-chip"
            }`}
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
          data-press="tint"
          className="group absolute top-1 right-1 grid h-12 w-[52px] place-items-center pt-1"
        >
          <span className="grid size-[38px] place-items-center rounded-[12px] text-[22px] text-sub group-active:bg-chip group-active:text-fg">
            <Icon name="settings" />
          </span>
        </button>
      )}
    </nav>
  );
}
