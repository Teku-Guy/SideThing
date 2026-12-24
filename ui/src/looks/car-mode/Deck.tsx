import { gradientOf } from "../../components/DeckTile";
import { Icon } from "../../components/Icon";
import { holdProps } from "../../moments/holdProps";
import type { ScreenProps } from "../registry";

/**
 * Car Mode's Deck screen: eight big tiles filling the screen, and a row of dots under them
 * for which page of the deck is showing. The slice has no greeting, no recent row and no
 * mini player, so this screen adds none.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const tiles = Array.isArray(deck.tiles) ? deck.tiles : [];
  const pages = Array.isArray(deck.pages) ? deck.pages : [];
  // An index that is missing, odd or past the end marks no dot, rather than the wrong one.
  const page = Number.isInteger(deck.page) && deck.page >= 0 && deck.page < pages.length ? deck.page : -1;
  // The screen is the grid the slice has: four columns, two rows. More tiles than that are a
  // design that does not exist yet, so the extra ones are left off rather than push the dots
  // off the bottom. The dots get the same care: past a dozen they stop reading as a count.
  const shown = tiles.slice(0, 8);
  const dots = pages.slice(0, 12);

  return (
    <div className="flex h-full flex-col overflow-hidden px-9 pt-3.5">
      <div className="grid flex-1 grid-cols-4 grid-rows-2 gap-2.5">
        {shown.map((tile, index) => (
          <button
            key={`${tile.id}-${index}`}
            type="button"
            // A tile that needs a full hold never runs on a plain press: it runs once the hold
            // lasts. The tile says HOLD in words instead.
            onClick={tile.hold ? undefined : () => actions.runTile(tile.id)}
            {...holdProps(tile, actions)}
            data-focus={focus?.index === index || undefined}
            className="relative flex min-w-0 flex-col overflow-hidden rounded-[10px] p-3.5 text-left text-[20px] leading-[1.1] font-extrabold tracking-[-0.3px] text-tile-ink outline-offset-3 outline-acc data-focus:outline-3"
            style={{ backgroundImage: gradientOf(index) }}
          >
            {tile.label}
            {tile.hold && (
              <small className="mt-[5px] block text-[14px] font-bold tracking-[1.5px] opacity-[0.85]">HOLD</small>
            )}
            {tile.result && tile.result.trim() !== "" && (
              <span
                data-buddy-spot
                data-buddy-at="above"
                className="absolute bottom-3 left-3.5 inline-flex h-[26px] max-w-[calc(100%-28px)] items-center gap-[4px] rounded-[13px] bg-bk px-2.5 text-[14px] font-bold tracking-[0.5px] text-ok"
              >
                <Icon name="check" />
                <span className="truncate leading-[normal]">{tile.result}</span>
              </span>
            )}
            <Icon
              name={tile.icon}
              className="absolute -right-2.5 -bottom-3 text-[88px] rotate-[20deg] opacity-[0.92] [stroke-width:1.4] drop-shadow-tile-glyph"
            />
          </button>
        ))}
      </div>
      {/* The slice draws the pages as plain dots, not chips, so they stay dots: the current one
          carries aria-current, so it is the current page in words as well as by shape. */}
      <div role="group" aria-label="Deck pages" className="flex h-8 shrink-0 items-center justify-center gap-[7px]">
        {dots.map((name, index) => (
          <i
            key={`${name}-${index}`}
            aria-current={index === page ? "true" : undefined}
            className={index === page ? "h-1.5 w-[18px] rounded-full bg-fg" : "size-1.5 rounded-full bg-control"}
          />
        ))}
      </div>
    </div>
  );
}
