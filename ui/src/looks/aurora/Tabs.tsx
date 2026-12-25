import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/** The pill is 40 px high as drawn; a button on it reaches up to the edge of the screen, so the
 *  touch target is 48 px without changing how it looks. The screen itself begins right under it. */
const REACH = "group flex items-center justify-center before:absolute before:inset-x-0 before:-top-2 before:bottom-0 before:content-['']";

/**
 * Aurora's tabs: one glass pill across the top, with the current tab raised on it. The four are a
 * quarter of the screen each, so every word stands right under the button above the screen that
 * opens it. When Settings can be opened from here, its gear lies over the pill's right end, past
 * the last word.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  return (
    <nav aria-label="Screens" className="relative mt-2 grid h-10 grid-cols-4">
      <i
        aria-hidden="true"
        className="absolute inset-x-4 inset-y-0 rounded-[20px] border border-tabs-line shadow-tabs"
        style={{ backgroundImage: "var(--st-tabs-bg)" }}
      />
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`${REACH} relative text-[15px] font-semibold whitespace-nowrap`}
        >
          {/* As wide as its word, so the raised one on Deck ends before the gear. */}
          <span
            className={`flex h-8 items-center justify-center rounded-[16px] px-6 group-active:bg-fg/30 ${
              screen === current ? "bg-tab-on text-fg shadow-tab-on" : "text-sub"
            }${dim.includes(screen) ? " opacity-80" : ""}`}
          >
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
      {onSettings && (
        <button type="button" aria-label="Settings" onClick={onSettings} className={`${REACH} absolute inset-y-0 right-0 w-14`}>
          <span className="mr-4 grid size-8 place-items-center rounded-full text-[22px] text-sub group-active:bg-fg/30">
            <Icon name="settings" />
          </span>
        </button>
      )}
    </nav>
  );
}
