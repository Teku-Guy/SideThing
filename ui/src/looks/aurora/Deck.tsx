import { Icon } from "../../components/Icon";
import { holdProps } from "../../moments/holdProps";
import type { Deck as DeckData, DeckTile } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** How many gradient squares the look paints: the shared tile contract, so a tile past the
 * eighth starts at the first again rather than losing its colour. */
const SQUARES = 8;

/** The tile's gradient square, taken from the look the same way the tile row does. */
function gradientOf(index: number): string {
  const wanted = Number.isFinite(index) ? Math.trunc(index) : 0;
  return `var(--st-tile-${(Math.max(0, wanted) % SQUARES) + 1})`;
}

/**
 * One glass tile of the deck: a gradient square with its icon, the name under it, and for a
 * tile that only runs after a full hold the line saying so. A tile with a result wears the
 * check as its badge; the check is the whole meaning, so the badge says it to a reader and the
 * result's words stay out of the picture. A hold tile never runs on a plain press: it runs once
 * the hold lasts.
 */
function GlassTile({
  tile,
  index,
  onRun,
  actions,
  focused,
}: {
  tile: DeckTile;
  index: number;
  onRun?: () => void;
  actions: Actions;
  focused: boolean;
}) {
  const result = tile.result && tile.result.trim() !== "" ? tile.result.trim() : undefined;
  return (
    <button
      type="button"
      onClick={onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      className="relative flex min-w-0 flex-col items-center justify-center gap-3 overflow-hidden rounded-[20px] border border-glass-line text-center text-[16px] font-bold leading-[normal] shadow-glass backdrop-blur-[24px] outline-offset-3 outline-acc data-focus:outline-3"
      style={{ backgroundImage: "var(--st-glass)" }}
    >
      {result && (
        <span
          role="img"
          aria-label={result}
          className="absolute right-[10px] top-[10px] grid size-[24px] place-items-center rounded-full bg-run text-[16px] text-run-ink"
        >
          <Icon name="check" />
        </span>
      )}
      <span
        aria-hidden="true"
        data-buddy-spot={result ? true : undefined}
        data-buddy-at={result ? "right" : undefined}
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
        {tile.hold && <span className="block text-[14px] font-medium text-faint">Hold to run</span>}
      </span>
    </button>
  );
}

/**
 * Aurora's Deck screen: eight glass tiles floating over the sky, and under them the chips that
 * mark which page of the deck is open.
 */
export function Deck({ deck, actions, focus }: { deck: DeckData; actions: Actions; focus?: Focus }) {
  const pages = Array.isArray(deck.pages) ? deck.pages : [];
  const tiles = Array.isArray(deck.tiles) ? deck.tiles : [];
  // An index that is missing, odd or past the end marks no chip, rather than the wrong one.
  const page = Number.isInteger(deck.page) && deck.page >= 0 && deck.page < pages.length ? deck.page : -1;
  // The screen has room for eight tiles in two rows and a line of chips. More than that is a
  // design that does not exist yet, so the extra ones are left off instead of crushing the rows.
  const shown = tiles.slice(0, 8);
  const chips = pages.slice(0, 8);

  return (
    <div className="relative flex h-full flex-col overflow-hidden px-7 pt-3.5">
      {/* Two rows of glass filling the room above the chips: the rows stay their half of the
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
          />
        ))}
      </div>
      <div
        role="group"
        aria-label={chips.length > 0 ? `Deck page ${page + 1} of ${chips.length}` : "Deck pages"}
        className="flex h-[34px] shrink-0 items-center justify-center gap-[7px]"
      >
        {chips.map((name, index) => (
          <span
            key={`${name}-${index}`}
            aria-hidden="true"
            aria-current={index === page ? "true" : undefined}
            className={`block h-[6px] flex-none rounded-full ${
              index === page ? "w-[18px] bg-fg" : "w-[6px] bg-fg/35"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
