import { Icon } from "../../components/Icon";
import { SCREEN_NAMES, SCREENS } from "../../settings";
import type { TabsProps } from "../registry";

/**
 * Vinyl's tabs: plain words, the current one bright with a line of the accent under it, and a gear
 * at the far right. Each word stays under its own top button, a quarter of the width each: the last
 * tab gives the gear its right end and makes up for it on the left.
 *
 * While some screens are dimmed they are the quiet ones, in a thin letter, and the others go
 * bright. Fading them instead would leave words too pale to read on tabs that still work.
 */
export function Tabs({ current, onPick, dim = [], onSettings }: TabsProps) {
  return (
    <nav className="relative grid grid-cols-4" aria-label="Screens">
      {SCREENS.map((screen) => {
        const dimmed = dim.includes(screen);
        const tone = dimmed ? "font-normal text-faint" : `font-semibold ${screen === current || dim.length > 0 ? "text-fg" : "text-faint"}`;
        return (
          <button
            key={screen}
            type="button"
            aria-current={screen === current ? "page" : undefined}
            onClick={() => onPick(screen)}
            className={`flex h-[52px] items-center justify-center text-[15px] whitespace-nowrap active:text-acc ${tone} ${
              onSettings ? "last-of-type:mr-[52px] last-of-type:pl-[52px]" : ""
            }`}
          >
            <span className={screen === current ? "border-b-2 border-acc pb-[5px]" : ""}>{SCREEN_NAMES[screen]}</span>
          </button>
        );
      })}
      {onSettings && (
        <div className="absolute top-0 right-0">
          <button type="button" aria-label="Settings" onClick={onSettings} className="grid size-[52px] place-items-center text-[22px] text-sub active:text-acc">
            <Icon name="settings" />
          </button>
        </div>
      )}
    </nav>
  );
}
