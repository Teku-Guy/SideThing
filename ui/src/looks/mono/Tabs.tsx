import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/** Mono's tabs: plain words, the current one bright and the rest dim. */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav className="grid grid-cols-4" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`flex h-[52px] items-center justify-center text-[15px] font-medium whitespace-nowrap active:bg-fg/15 active:text-fg ${
            screen === current ? "text-fg" : "text-faint"
          }${dim.includes(screen) ? " opacity-50" : ""}`}
        >
          {SCREEN_NAMES[screen]}
        </button>
      ))}
    </nav>
  );
}
