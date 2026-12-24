import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/** The four tabs under the Car Thing's four top buttons. Keys 1 to 4 stand in for the buttons. */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav className="grid grid-cols-4 pt-1.5" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className="flex h-[46px] items-center justify-center whitespace-nowrap"
        >
          <span
            className={`inline-flex h-[34px] items-center rounded-full px-[18px] text-[15px] font-semibold ${
              screen === current ? "bg-acc text-ink" : "bg-chip text-fg"
            }${dim.includes(screen) ? " opacity-[0.32]" : ""}`}
          >
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
    </nav>
  );
}
