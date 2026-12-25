import { Icon } from "../../components/Icon";
import { pageIndex, pageNames, tileNote, tilesToShow, tileState, type TileState } from "../../data/deck";
import type { DeckTile } from "../../data/types";
import { moreOf } from "../../data/words";
import { holdProps } from "../../moments/holdProps";
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";

/** News is as bright as the icon and a failure is in the danger colour; a hint stays quiet. */
const NOTE_COLOUR: Record<TileState, string> = { idle: "text-sub", running: "text-soft", done: "text-fg", failed: "text-bad" };

/**
 * One tile of Mono's deck: the icon, the name, and one line under it for what happened
 * or for a tile that only runs after a full hold. Mono has no fills, so the tiles are
 * separated by hairlines instead of panels. The hairlines belong to the cell and not to
 * the button, so a press never moves them.
 */
function Tile({ tile, index, actions, focused }: { tile: DeckTile; index: number; actions: Actions; focused: boolean }) {
  const state = tileState(tile);
  // The last tile of a row has no line on its right, and the bottom row has none under it.
  const edges = `${index % 4 === 3 ? "" : "border-r "}${index >= 4 ? "" : "border-b "}border-rule`;

  return (
    <div className={`grid min-w-0 grid-cols-[minmax(0,1fr)] ${edges}`}>
      <button
        type="button"
        // A hold tile never runs on a plain press: it runs once the hold lasts.
        onClick={tile.hold ? undefined : () => actions.runTile(tile.id)}
        {...holdProps(tile, actions)}
        data-press="tint"
        data-focus={focused || undefined}
        // With no name to read, the tile shows only its icon.
        aria-label={tile.label?.trim() ? undefined : tile.id || "Deck action"}
        className="flex min-w-0 flex-col items-center justify-center gap-3 px-2 text-center text-[16px] font-medium text-soft -outline-offset-8 outline-acc [--st-rad:0px] active:transform-none! active:text-fg data-focus:text-fg data-focus:outline-2"
      >
        <Icon name={tile.icon} className="text-[32px] text-fg [stroke-width:1.4]" />
        <span className="relative block w-full">
          <span className="block truncate">{tile.label}</span>
          {/* It hangs below and takes no room, so the icon and the name stay in the middle of the cell. */}
          <span className={`absolute inset-x-0 top-full truncate text-[14px] leading-[21px] ${NOTE_COLOUR[state]}`}>{tileNote(tile)}</span>
        </span>
      </button>
    </div>
  );
}

/**
 * Mono's Deck screen: two rows of four actions, held apart by hairlines, and under them the pages,
 * in words like the tabs. A deck of one page has no words there.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const pages = pageNames(deck);
  const open = pageIndex(deck);
  return (
    <div className="flex h-full flex-col px-12">
      <div className="-mx-5 mt-2.5 grid flex-1 grid-cols-4 grid-rows-[repeat(2,minmax(0,1fr))]">
        {shown.map((tile, index) => (
          <Tile key={`${tile.id}-${index}`} tile={tile} index={index} actions={actions} focused={focus?.index === index} />
        ))}
      </div>
      {/* The buddy stands at the right end of this row, clear of the tiles, and the words stop short of it. */}
      <div data-buddy-spot data-buddy-at="bottom-right" className="flex h-[76px] flex-none items-center gap-4 pr-[88px]">
        {pages.length > 1 && (
          <div role="group" aria-label="Deck pages" className="-ml-4 flex min-w-0">
            {pages.map((name, index) => (
              <button
                key={`${name}-${index}`}
                type="button"
                aria-pressed={index === open}
                data-press="tint"
                onClick={() => actions.showDeckPage(index)}
                className={`h-[52px] min-w-12 truncate px-4 text-[15px] font-medium [--st-rad:0px] active:text-fg ${
                  index === open ? "flex-none text-fg" : "text-faint"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {more > 0 && <span className="ml-auto flex-none text-[14px] text-sub">{moreOf(more, "tile")}</span>}
      </div>
    </div>
  );
}
