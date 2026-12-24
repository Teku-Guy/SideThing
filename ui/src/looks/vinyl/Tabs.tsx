import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/** Vinyl's tabs: plain words, the current one bright with a line of the accent under it. */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav className="grid grid-cols-4" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`flex h-[52px] items-center justify-center text-[15px] font-semibold whitespace-nowrap active:text-acc ${
            screen === current ? "text-fg" : "text-faint"
          }${dim.includes(screen) ? " opacity-50" : ""}`}
        >
          <span className={screen === current ? "border-b-2 border-acc pb-[5px]" : ""}>{SCREEN_NAMES[screen]}</span>
        </button>
      ))}
    </nav>
  );
}
