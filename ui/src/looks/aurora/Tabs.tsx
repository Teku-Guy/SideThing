import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/** Aurora's tabs: one glass pill across the top, with the current tab raised on it. */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav
      aria-label="Screens"
      className="mx-4 mt-2 grid h-10 grid-cols-4 rounded-[20px] border border-tabs-line p-[3px] shadow-tabs"
      style={{ backgroundImage: "var(--st-tabs-bg)" }}
    >
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          // The pill is 40 px high as drawn; the button reaches 9 px past it above and below,
          // so the touch target is 50 px without changing how it looks.
          className="group relative flex items-center justify-center text-[15px] font-semibold whitespace-nowrap before:absolute before:inset-x-0 before:-inset-y-[9px] before:content-['']"
        >
          <span
            className={`flex size-full items-center justify-center rounded-[17px] group-active:bg-fg/30 ${
              screen === current ? "bg-tab-on text-fg shadow-tab-on" : "text-sub"
            }${dim.includes(screen) ? " opacity-50" : ""}`}
          >
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
    </nav>
  );
}
