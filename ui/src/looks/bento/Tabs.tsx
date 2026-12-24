import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/** Bento's tabs: quiet words, the current one on a small raised card. */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav className="grid grid-cols-4 px-6 pt-1" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className="group mx-1 flex h-12 items-center justify-center pt-1 whitespace-nowrap"
        >
          <span
            className={`inline-flex h-[34px] items-center rounded-[12px] px-4 text-[15px] font-semibold ${
              screen === current ? "bg-tab text-fg shadow-tab" : "text-sub group-active:bg-chip"
            }${dim.includes(screen) ? " opacity-50" : ""}`}
          >
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
    </nav>
  );
}
