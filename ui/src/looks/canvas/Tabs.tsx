import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/**
 * Canvas's tabs: small capitals over the picture, the current one bright with a green dot. Each
 * stays under its own button of the Car Thing, so the gear takes its room from the empty end of
 * the last tab, whose name does not move. While the PC is off the bar says so (`data-pc-off`), and tokens.css
 * paints the night behind the screens that need the PC.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  return (
    <nav data-pc-off={dim.length > 0 || undefined} className="relative grid grid-cols-4" aria-label="Screens">
      {SCREENS.map((screen, index) => (
        <button
          key={screen}
          type="button"
          aria-current={screen === current ? "page" : undefined}
          onClick={() => onPick(screen)}
          className={`flex h-[52px] items-center justify-center rounded-look text-[14px] tracking-[1.4px] whitespace-nowrap uppercase [text-shadow:0_1px_8px_rgb(var(--st-bk)/0.5)] active:bg-frost active:text-fg ${
            screen === current ? "font-bold text-fg" : dim.includes(screen) ? "font-medium text-fg/62" : "font-bold text-fg/80"
          }${onSettings && index === SCREENS.length - 1 ? " mr-14 pl-14" : ""}`}
        >
          <span>
            {screen === current && <i className="mr-2 inline-block size-1.5 rounded-full bg-ok align-[2px]" />}
            {SCREEN_NAMES[screen]}
          </span>
        </button>
      ))}
      {onSettings && (
        <button
          type="button"
          aria-label="Settings"
          onClick={onSettings}
          className="absolute top-0 right-0 grid h-[52px] w-14 place-items-center rounded-look text-[22px] text-fg/80 active:bg-frost active:text-fg"
        >
          <Icon name="settings" />
        </button>
      )}
    </nav>
  );
}
