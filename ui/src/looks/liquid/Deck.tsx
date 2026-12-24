import { Icon } from "../../components/Icon";
import { holdProps } from "../../moments/holdProps";
import type { DeckTile } from "../../data/types";
import type { ScreenProps } from "../registry";

/**
 * One tile of Liquid's deck: a whole panel of glass with the icon over the name, and a quiet
 * line under the name — "On" for a tile that is on, "Hold" for one that only runs after a full
 * hold. A tile with a result wears the filled glass, so the result's own words stay out of the
 * picture and go to the label instead. `onRun` is the screen's action for this tile; a tile that
 * needs a hold never runs on a plain press: it runs once the hold lasts.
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
  const result = typeof tile.result === "string" && tile.result.trim() !== "" ? tile.result.trim() : undefined;
  const line = result ? "On" : tile.hold ? "Hold" : undefined;
  return (
    <button
      type="button"
      onClick={tile.hold ? undefined : onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      aria-label={result ? `${tile.label}: ${result}` : undefined}
      data-buddy-spot={result ? true : undefined}
      data-buddy-at={result ? "top-right" : undefined}
      className={`lg flex min-w-0 flex-col items-center justify-center gap-2.5 rounded-[32px] px-2 outline-offset-3 outline-acc data-focus:outline-3 ${
        result ? "on" : ""
      }`}
    >
      <Icon name={tile.icon} className="text-[36px]" />
      {/* truncate sits on the text's own spans: the button may not clip, or the glass behind
          it would be cut off from the wallpaper. */}
      <span className="min-w-0 max-w-full text-center text-[16px] font-semibold">
        <span className="block truncate">{tile.label}</span>
        {line && <small className="block truncate text-[14px] font-medium opacity-75">{line}</small>}
      </span>
    </button>
  );
}

/**
 * Liquid's Deck screen: eight tiles of glass in two rows of four, and the page dots under them.
 * No greeting, no page chips, no recent runs and no mini player: the slice has none of those.
 * The words carry the look's soft shadow; the filled tile and the tabs take none, which
 * glass.css already does. No wrapper is positioned, clipped or animated, so the glass keeps
 * its grip on the wallpaper.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const pages = Array.isArray(deck.pages) ? deck.pages : [];
  // Two rows of four is all the screen has room for; more tiles than that belong to a page
  // the slice does not draw, so the extra ones are left off instead of squashing the rows.
  const tiles = (Array.isArray(deck.tiles) ? deck.tiles : []).slice(0, 8);
  // A page index that is missing, odd or past the end marks no dot, rather than the wrong one.
  const page = Number.isInteger(deck.page) && deck.page >= 0 && deck.page < pages.length ? deck.page : -1;

  return (
    <div className="flex h-full flex-col px-7 pt-3 [text-shadow:var(--st-text-shadow)]">
      <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-3">
        {tiles.map((tile, index) => (
          <Tile key={`${tile.id}-${index}`} tile={tile} onRun={() => actions.runTile(tile.id)} actions={actions} focused={focus?.index === index} />
        ))}
      </div>
      {/* The slice's dots are an indicator, not a control: the wide one is the page in view,
          and it is marked as the current one rather than only sized and coloured. */}
      <div role="group" aria-label="Deck pages" className="flex h-[34px] items-center justify-center gap-[7px]">
        {pages.map((name, index) => (
          <span
            key={`${name}-${index}`}
            aria-current={index === page ? "true" : undefined}
            className={`h-1.5 rounded-full ${index === page ? "w-[18px] bg-fg" : "w-1.5 bg-fg/45"}`}
          />
        ))}
      </div>
    </div>
  );
}
