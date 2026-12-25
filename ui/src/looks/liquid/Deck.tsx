import { Icon } from "../../components/Icon";
import { pageIndex, pageNames, tileNote, tilesToShow, tileState } from "../../data/deck";
import type { DeckTile } from "../../data/types";
import { moreOf } from "../../data/words";
import { holdProps } from "../../moments/holdProps";
import type { ScreenProps } from "../registry";

/** The most page dots the row has room for. With more pages it draws the ones round the open page. */
const MAX_DOTS = 7;

/**
 * One tile of Liquid's deck: a whole panel of glass with the icon over the name in its middle, and
 * a quiet line that says what the tile is doing. The line hangs under the name and takes no room,
 * so nothing moves when its words come and go. A tile that has run wears the filled glass; one that
 * failed takes a deeper glass and says so in the warning colour, with a sign, on two lines if need be. `onRun` is the screen's action for
 * this tile; a tile that needs a hold never runs on a plain press: it runs once the hold lasts.
 */
function Tile({
  tile,
  onRun,
  actions,
  focused,
  tooShort,
}: {
  tile: DeckTile;
  onRun?: () => void;
  actions: ScreenProps["actions"];
  focused: boolean;
  tooShort: boolean;
}) {
  const state = tileState(tile);
  const failed = state === "failed";
  const note = tileNote(tile);
  return (
    <button
      type="button"
      onClick={tile.hold ? undefined : onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      className={`lg flex min-w-0 flex-col items-center justify-center gap-2 rounded-[32px] px-2 outline-offset-3 outline-acc data-focus:outline-3 ${
        state === "done" ? "on" : failed ? "lg-deep" : ""
      }`}
    >
      <Icon name={tile.icon} className="text-[38px]" />
      {/* truncate sits on the text's own spans: the button may not clip, or the glass behind
          it would be cut off from the wallpaper. */}
      <span className="w-full text-center text-[17px] leading-6 font-semibold">
        <span className="block truncate">{tile.label}</span>
        {note !== "" && (
          <small className={`absolute inset-x-0 top-full line-clamp-2 text-[14px] leading-5 font-semibold text-balance ${failed ? "text-warn" : ""}`}>
            {failed && <Icon name="alert" className="mr-1 inline-block align-[-2px] text-[16px]" />}
            {tooShort ? <span className="rounded-full bg-acc px-2 py-0.5 font-bold text-ink [text-shadow:none]">{note}</span> : note}
          </small>
        )}
      </span>
    </button>
  );
}

/**
 * Liquid's Deck screen: eight tiles of glass in two rows of four, and under them the page dots, with
 * the open page's name before them. The dots stay in the middle whatever the name is.
 * The words carry the look's soft shadow; the filled tile and the tabs take none, which
 * glass.css already does. No wrapper is positioned, clipped or animated, so the glass keeps
 * its grip on the wallpaper.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const page = pageIndex(deck);
  const pages = pageNames(deck);
  const first = Math.max(0, Math.min(page - Math.floor(MAX_DOTS / 2), pages.length - MAX_DOTS));
  return (
    <div className="flex h-full flex-col px-7 pt-3 [text-shadow:var(--st-text-shadow)]">
      <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-3">
        {shown.map((tile, index) => (
          <Tile key={`${tile.id}-${index}`} tile={tile} onRun={() => actions.runTile(tile.id)} actions={actions} focused={focus?.index === index} tooShort={focus?.index === index && focus.tooShort === true} />
        ))}
      </div>
      {/* Each dot is a button of a full finger's size; only the dot in its middle is drawn. */}
      <div className="grid h-12 flex-none grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        {page >= 0 && (
          <div className="lg lg-small col-start-1 flex max-w-full min-w-0 gap-2 justify-self-end rounded-full px-3.5 py-1 text-[14px] leading-5 font-semibold">
            <span className="truncate">{pages[page]}</span>
            {pages.length > MAX_DOTS && <span className="flex-none whitespace-nowrap">{`${page + 1} of ${pages.length}`}</span>}
          </div>
        )}
        <div role="group" aria-label="Deck pages" className="col-start-2 flex">
          {pages.slice(first, first + MAX_DOTS).map((name, row) => {
            const index = first + row;
            return (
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
            );
          })}
        </div>
        {more > 0 && (
          <div className="lg lg-small col-start-3 justify-self-start rounded-full px-3.5 py-1 text-[14px] leading-5 font-semibold whitespace-nowrap">
            <span>{moreOf(more, "tile")}</span>
          </div>
        )}
      </div>
    </div>
  );
}
