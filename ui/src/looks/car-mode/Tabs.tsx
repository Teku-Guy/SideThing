import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/**
 * Car Mode's tabs: plain words, the current one bright with a short green bar under it. The bar
 * is under the word, not on the edge of the screen, because the timer frame runs along the edge.
 */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav className="grid grid-cols-4 gap-2 px-4" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`relative flex h-[52px] items-center justify-center rounded-[10px] text-[18px] font-semibold whitespace-nowrap active:bg-chip active:text-fg ${
            screen === current ? "text-fg" : "text-faint"
          }${dim.includes(screen) ? " opacity-50" : ""}`}
        >
          {screen === current && <i className="absolute bottom-1 left-1/2 -ml-[18px] h-[4px] w-9 rounded-full bg-acc" />}
          {SCREEN_NAMES[screen]}
        </button>
      ))}
    </nav>
  );
}
