import { Icon } from "../../components/Icon";
import { pageIndex, pageNames, tileNote, tilesToShow, tileState } from "../../data/deck";
import type { DeckTile } from "../../data/types";
import { holdProps } from "../../moments/holdProps";
import type { ScreenProps } from "../registry";

/**
 * One tile of Liquid's deck: a whole panel of glass with the icon over the name, and a quiet
 * line under the name that says what the tile is doing. The line is always there, so nothing
 * moves when its words come and go. A tile that has run wears the filled glass; one that failed
 * keeps the clear glass and says so in the warning colour. `onRun` is the screen's action for
 * this tile; a tile that needs a hold never runs on a plain press: it runs once the hold lasts.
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
  const failed = state === "failed";
  return (
    <button
      type="button"
      onClick={tile.hold ? undefined : onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      className={`lg flex min-w-0 flex-col items-center justify-center gap-2 rounded-[32px] px-2 outline-offset-3 outline-acc data-focus:outline-3 ${
        state === "done" ? "on" : ""
      }`}
    >
      <Icon name={tile.icon} className="text-[38px]" />
      {/* truncate sits on the text's own spans: the button may not clip, or the glass behind
          it would be cut off from the wallpaper. */}
      <span className="min-w-0 max-w-full text-center text-[17px] font-semibold">
        <span className="block truncate">{tile.label}</span>
        <small className={`block h-5 truncate text-[14px] leading-5 font-semibold ${failed ? "text-warn" : ""}`}>{tileNote(tile)}</small>
      </span>
    </button>
  );
}

/**
 * Liquid's Deck screen: eight tiles of glass in two rows of four, and the page dots under them.
 * The words carry the look's soft shadow; the filled tile and the tabs take none, which
 * glass.css already does. No wrapper is positioned, clipped or animated, so the glass keeps
 * its grip on the wallpaper.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const page = pageIndex(deck);
  return (
    <div className="flex h-full flex-col px-7 pt-3 [text-shadow:var(--st-text-shadow)]">
      <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-3">
        {shown.map((tile, index) => (
          <Tile key={`${tile.id}-${index}`} tile={tile} onRun={() => actions.runTile(tile.id)} actions={actions} focused={focus?.index === index} />
        ))}
      </div>
      {/* Each dot is a button of a full finger's size; only the dot in its middle is drawn. */}
      <div role="group" aria-label="Deck pages" className="flex h-12 flex-none items-center justify-center gap-2">
        {pageNames(deck).map((name, index) => (
          <button
            key={`${name}-${index}`}
            type="button"
            aria-label={name}
            aria-current={index === page ? "true" : undefined}
            onClick={() => actions.showDeckPage(index)}
            data-press="tint"
            className="group grid size-12 place-items-center"
          >
            <i className={`block h-2 rounded-full group-active:bg-fg ${index === page ? "w-6 bg-fg" : "w-2 bg-fg/60"}`} />
          </button>
        ))}
        {more > 0 && (
          <div className="lg lg-small rounded-full px-3.5 py-1 text-[14px] font-semibold whitespace-nowrap">
            <span>{`+${more} more`}</span>
          </div>
        )}
      </div>
    </div>
  );
}
