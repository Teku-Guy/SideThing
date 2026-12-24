import { Icon } from "../../components/Icon";
import { pageIndex, pageNames, tileNote, tilesToShow, tileState } from "../../data/deck";
import { holdProps } from "../../moments/holdProps";
import type { DeckTile } from "../../data/types";
import type { ScreenProps } from "../registry";

const MARK = "absolute top-[14px] right-[14px] grid size-6 place-items-center rounded-full text-[16px]";

/**
 * One frosted tile of Canvas's deck: the icon at the top of the tile, the name at the bottom, a
 * quiet line under the name that says what the tile is doing or needs, and in the corner a mint
 * check once it has run or a warning mark if it failed. `onRun` is the screen's action for this
 * tile; a tile that needs a hold never runs on a plain press: it runs once the hold lasts.
 */
function Tile({
  tile,
  onRun,
  actions,
  focused,
}: {
  tile: DeckTile;
  onRun?: () => void;
  actions: ScreenProps["actions"];
  focused: boolean;
}) {
  const state = tileState(tile);
  const done = state === "done";
  return (
    <button
      type="button"
      onClick={tile.hold ? undefined : onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      className="relative flex min-w-0 flex-col justify-between rounded-look border border-frost-line bg-frost p-4 text-left text-[17px] leading-[1.15] font-bold backdrop-blur-[20px] outline-offset-3 outline-acc active:bg-fg/35 data-focus:outline-4"
    >
      <Icon name={tile.icon} className="text-[34px]" />
      {/* The marks are pictures: the line under the name says the same in words. */}
      {done && (
        <span aria-hidden="true" className={`${MARK} bg-done text-done-ink`}>
          <Icon name="check" />
        </span>
      )}
      {state === "failed" && (
        <span aria-hidden="true" className={`${MARK} bg-warn font-extrabold text-bk`}>
          !
        </span>
      )}
      <span
        data-buddy-spot={done || undefined}
        data-buddy-at={done ? "above" : undefined}
        data-buddy-shift={done ? 0.75 : undefined}
        className="min-w-0"
      >
        {/* Both lines come from data and can be longer than the tile: `truncate` keeps the tiles
            beside it where they are. The second line keeps its height when it is empty. */}
        <span className="block truncate">{tile.label}</span>
        <span className={`mt-0.5 block h-[17px] truncate text-[14px] ${state === "failed" ? "font-bold text-warn" : "font-medium text-sub"}`}>
          {tileNote(tile)}
        </span>
      </span>
    </button>
  );
}

/**
 * How far a page's dot is drawn from the middle of its 48 px button, in px. The dots stand closer
 * together than the buttons do, and never more than 12 px off, so a finger on a dot is well
 * inside its own button.
 */
function dotShift(index: number, count: number): number {
  const nearer = count > 1 ? Math.min(12, 24 / (count - 1)) : 0;
  return ((count - 1) / 2 - index) * nearer;
}

/**
 * Canvas's Deck screen: the tiles of actions laid straight on the picture in two frosted rows of
 * four, with the page dots under them. No greeting, no recent runs and no mini player: the slice
 * has none of those.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const page = pageIndex(deck);
  const pages = pageNames(deck);

  return (
    <div className="flex h-full flex-col px-8">
      <div className="mt-2 grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-3">
        {shown.map((tile, index) => (
          <Tile key={`${tile.id}-${index}`} tile={tile} onRun={() => actions.runTile(tile.id)} actions={actions} focused={focus?.index === index} />
        ))}
      </div>
      {/* Each dot is a button, much larger than it looks. The wide one is the page in view. */}
      <div role="group" aria-label="Deck pages" className="relative flex h-12 flex-none items-center justify-center">
        {pages.map((name, index) => (
          <button
            key={`${name}-${index}`}
            type="button"
            aria-label={name}
            aria-current={index === page ? "true" : undefined}
            onClick={() => actions.showDeckPage(index)}
            className="group grid size-12 place-items-center"
          >
            <span
              className={`h-2 rounded-full group-active:bg-fg ${index === page ? "w-6 bg-fg" : "w-2 bg-fg/60"}`}
              style={{ transform: `translateX(${dotShift(index, pages.length)}px)` }}
            />
          </button>
        ))}
        {more > 0 && <span className="absolute right-0 text-[14px] font-bold text-sub">{`+${more} more`}</span>}
      </div>
    </div>
  );
}
