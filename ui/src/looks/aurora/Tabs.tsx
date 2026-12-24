import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/** The pill is 40 px high as drawn; a button in it reaches 9 px past its own box above and below,
 *  so the touch target is 50 px without changing how it looks. */
const REACH = "group relative flex items-center justify-center before:absolute before:inset-x-0 before:-inset-y-[9px] before:content-['']";

/** Aurora's tabs: one glass pill across the top, with the current tab raised on it and, when
 *  Settings can be opened from here, a gear at its right end. */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  return (
    <nav
      aria-label="Screens"
      className={`mx-4 mt-2 grid h-10 rounded-[20px] border border-tabs-line p-[3px] shadow-tabs ${
        onSettings ? "grid-cols-[repeat(4,1fr)_52px]" : "grid-cols-4"
      }`}
      style={{ backgroundImage: "var(--st-tabs-bg)" }}
    >
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`${REACH} text-[15px] font-semibold whitespace-nowrap`}
        >
          <span
            className={`flex size-full items-center justify-center rounded-[17px] group-active:bg-fg/30 ${
              screen === current ? "bg-tab-on text-fg shadow-tab-on" : "text-sub"
            }${dim.includes(screen) ? " opacity-80" : ""}`}
          >
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
      {onSettings && (
        <button type="button" aria-label="Settings" onClick={onSettings} className={REACH}>
          <span className="flex size-full items-center justify-center rounded-[17px] text-[22px] text-sub group-active:bg-fg/30">
            <Icon name="settings" />
          </span>
        </button>
      )}
    </nav>
  );
}
