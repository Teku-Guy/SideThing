import { oneLineNote } from "../../components/lines";
import { Icon } from "../../components/Icon";
import { holdProps } from "../../moments/holdProps";
import { pageCount, pageIndex, pageNames, tileNote, tilesToShow, tileState } from "../../data/deck";
import { moreOf } from "../../data/words";
import type { Deck as DeckData, DeckTile } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** How many gradient squares the look paints: the shared tile contract, so a tile past the
 * eighth starts at the first again rather than losing its colour. */
const SQUARES = 8;

/** The row under the tiles has room for this many page dots, each a full touch target, between
 * the open page's name and the count of tiles left off. */
const MAX_DOTS = 7;

/** The tiles stand in rows of this many. */
const COLUMNS = 4;

/**
 * The tile the buddy stands on when `done` has just worked: one in the lower row, under a tile with
 * nothing written at its foot, so it covers no word and no icon. The nearest such column to the
 * tile that worked, or -1 when there is none.
 */
function buddyTile(tiles: DeckTile[], done: number): number {
  const free = tiles.map((_, index) => index).filter((index) => index >= COLUMNS && tileNote(tiles[index - COLUMNS]!) === "");
  const away = (index: number) => Math.abs((index % COLUMNS) - (done % COLUMNS));
  return free.reduce((best, index) => (best < 0 || away(index) < away(best) ? index : best), -1);
}

/** The tile's gradient square, taken from the look the same way the tile row does. */
function gradientOf(index: number): string {
  const wanted = Number.isFinite(index) ? Math.trunc(index) : 0;
  return `var(--st-tile-${(Math.max(0, wanted) % SQUARES) + 1})`;
}

/**
 * One glass tile of the deck: a gradient square with its icon, the name under it, and a line
 * that says how it went or that it needs a hold. The line keeps its place when there is nothing
 * to say. Only a tile that worked wears the check; one that failed says so and wears the warning sign
 * and an edge in the danger colour. A hold tile never runs on a plain press: it runs once the hold lasts.
 */
function GlassTile({
  tile,
  index,
  onRun,
  actions,
  focused,
  tooShort,
  buddy,
}: {
  tile: DeckTile;
  index: number;
  onRun?: () => void;
  actions: Actions;
  focused: boolean;
  tooShort: boolean;
  /** The buddy stands on this tile. */
  buddy: boolean;
}) {
  const state = tileState(tile);
  const done = state === "done";
  const failed = state === "failed";
  return (
    <button
      type="button"
      onClick={onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      data-buddy-spot={buddy || undefined}
      data-buddy-at={buddy ? "above" : undefined}
      data-buddy-shift={buddy ? 0.84 : undefined}
      className={`relative flex min-w-0 flex-col items-center justify-center gap-2.5 overflow-hidden rounded-[20px] border text-center text-[16px] font-bold leading-[normal] shadow-glass backdrop-blur-[24px] outline-offset-3 outline-acc active:bg-fg/25 data-focus:outline-3 ${
        failed ? "border-bad" : "border-glass-line"
      }`}
      style={{ backgroundImage: "var(--st-glass)" }}
    >
      {done && (
        <span
          aria-hidden="true"
          className="absolute right-[10px] top-[10px] grid size-[24px] place-items-center rounded-full bg-run text-[16px] text-run-ink"
        >
          <Icon name="check" />
        </span>
      )}
      {failed && (
        <span aria-hidden="true" className="absolute right-[10px] top-[10px] text-[24px] text-bad">
          <Icon name="alert" />
        </span>
      )}
      <span
        aria-hidden="true"
        className="grid size-[60px] flex-none place-items-center rounded-[19px] text-[28px] text-tile-ink shadow-blobi"
        style={{ backgroundImage: gradientOf(index) }}
      >
        <Icon name={tile.icon} />
      </span>
      {/* One block, as the prototype nests the hold line inside the name's box: the row's gap
          sits above this block only, never between the two lines. truncate, not wrap: the name
          holds the single line the picture shows, and the row is the control to press. */}
      <span className="flex w-full min-w-0 flex-col items-center">
        <span className="w-full min-w-0 truncate px-2">{tile.label}</span>
        <span className={`block h-5 w-full truncate px-2 text-[14px] leading-5 ${failed || tooShort ? "font-bold" : "font-medium text-sub"}`}>{oneLineNote(tile)}</span>
      </span>
    </button>
  );
}

/**
 * Aurora's Deck screen: eight glass tiles floating over the sky, and under them the name of the
 * open page and a dot for each page, which opens it. With more pages than dots, the dots move along
 * with the open page, and a smaller one at an end says that there are more that way.
 */
export function Deck({ deck, actions, focus }: { deck: DeckData; actions: Actions; focus?: Focus }) {
  const { shown, more } = tilesToShow(deck);
  const pages = pageNames(deck);
  const page = pageIndex(deck);
  const first = Math.max(0, Math.min(page - Math.floor(MAX_DOTS / 2), pages.length - MAX_DOTS));
  const last = Math.min(pages.length, first + MAX_DOTS) - 1;
  const done = shown.findIndex((tile) => tileState(tile) !== "idle");
  const buddyOn = done < 0 ? -1 : buddyTile(shown, done);

  return (
    <div className="relative flex h-full flex-col overflow-hidden px-7 pt-3.5">
      {/* Two rows of glass filling the room above the dots: the rows stay their half of the
          screen whether the deck is full or not, so an empty or short deck moves nothing. */}
      <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-[repeat(2,1fr)] gap-3">
        {shown.map((tile, index) => (
          <GlassTile
            key={`${tile.id}-${index}`}
            tile={tile}
            index={index}
            onRun={tile.hold ? undefined : () => actions.runTile(tile.id)}
            actions={actions}
            focused={focus?.index === index}
            tooShort={focus?.index === index && focus.tooShort === true}
            buddy={index === buddyOn}
          />
        ))}
      </div>
      <div
        role="group"
        aria-label={page >= 0 ? `Deck page ${page + 1} of ${pageCount(deck)}` : "Deck pages"}
        className="relative flex h-12 shrink-0 items-center justify-center gap-2"
      >
        {pages.length > 1 && page >= 0 && (
          <span className="absolute left-0 max-w-[176px] truncate rounded-full bg-(image:--st-control-scrim) px-3 py-1 text-[15px] font-semibold text-sub">{pages[page]}</span>
        )}
        {pages.length > 1 &&
          pages.slice(first, last + 1).map((name, place) => {
            const index = first + place;
            const goesOn = (index === first && first > 0) || (index === last && last < pages.length - 1);
            return (
              <button
                key={`${name}-${index}`}
                type="button"
                aria-label={name}
                aria-current={index === page ? "page" : undefined}
                onClick={() => actions.showDeckPage(index)}
                data-press="tint"
                className="group grid size-12 place-items-center"
              >
                <span
                  className={`block rounded-full group-active:bg-fg ${
                    index === page ? "h-2 w-[22px] bg-fg" : goesOn ? "size-[5px] bg-fg/50" : "size-2 bg-fg/50"
                  }`}
                />
              </button>
            );
          })}
        {more > 0 && <span className="absolute right-0 rounded-full bg-(image:--st-control-scrim) px-3 py-1 text-[15px] font-semibold text-sub">{moreOf(more, "tile")}</span>}
      </div>
    </div>
  );
}
