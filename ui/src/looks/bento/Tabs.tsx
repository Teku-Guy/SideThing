import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/** Bento's tabs: quiet words, the current one on a small raised card. */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav className="grid grid-cols-4 px-6 pt-2" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className="flex h-11 items-center justify-center whitespace-nowrap"
        >
          <span
            className={`inline-flex h-[34px] items-center rounded-[12px] px-4 text-[15px] font-semibold ${
              screen === current ? "bg-tab text-fg shadow-tab" : "text-sub"
            }${dim.includes(screen) ? " opacity-[0.32]" : ""}`}
          >
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
    </nav>
  );
}
