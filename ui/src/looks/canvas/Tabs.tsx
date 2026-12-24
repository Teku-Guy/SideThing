import { SCREEN_NAMES, SCREENS, type ScreenId } from "../../settings";

/** Canvas's tabs: small capitals over the picture, the current one bright with a green dot. */
export function Tabs({ current, onPick, dim = [] }: { current: ScreenId; onPick: (screen: ScreenId) => void; dim?: readonly ScreenId[] }) {
  return (
    <nav className="grid grid-cols-4" aria-label="Screens">
      {SCREENS.map((screen) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`flex h-[52px] items-center justify-center rounded-look text-[14px] font-bold tracking-[1.4px] whitespace-nowrap uppercase [text-shadow:0_1px_8px_rgb(var(--st-bk)/0.5)] active:bg-frost active:text-fg ${
            screen === current ? "text-fg" : "text-fg/80"
          }${dim.includes(screen) ? " opacity-50" : ""}`}
        >
          <span>
            {screen === current && <i className="mr-2 inline-block size-1.5 rounded-full bg-ok align-[2px]" />}
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
    </nav>
  );
}
