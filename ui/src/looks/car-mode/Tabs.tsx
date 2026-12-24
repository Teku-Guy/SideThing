import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/** Car Mode's tabs: plain words, the current one bright with a short green bar above it. */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav className="grid grid-cols-4 px-4" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`relative flex h-[52px] items-center justify-center text-[16px] font-semibold whitespace-nowrap ${
            screen === current ? "text-fg" : "text-faint"
          }${dim.includes(screen) ? " opacity-[0.32]" : ""}`}
        >
          {screen === current && (
            <i className="absolute left-1/2 top-0 -ml-[18px] h-[3px] w-9 rounded-b-[3px] bg-acc" />
          )}
          {SCREEN_NAMES[screen]}
        </button>
      ))}
    </nav>
  );
}
