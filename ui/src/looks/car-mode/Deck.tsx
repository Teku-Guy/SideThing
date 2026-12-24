import { gradientOf } from "../../components/DeckTile";
import { Icon } from "../../components/Icon";
import { pageIndex, pageNames, tileNote, tilesToShow, tileState, type TileState } from "../../data/deck";
import { holdProps } from "../../moments/holdProps";
import type { ScreenProps } from "../registry";

/** The page row's width in px, less what "+12 more" takes when tiles are left off. */
const ROW = 728;
const MORE = 96;
/** The widest letters of a page name, on average, and what its button adds: the mark and the padding. */
const LETTER = 10;
const AROUND = 52;
/** When the names do not all fit, this many dots are drawn, the open page's always among them. */
const MAX_DOTS = 9;

/** Whether every page's name fits in the row in full. A name cut to a letter or two says nothing. */
const namesFit = (names: string[], room: number) =>
  names.reduce((sum, name) => sum + Math.max(48, [...name].length * LETTER + AROUND), 0) <= room;

const PAGE = "flex h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-[10px] text-[17px] font-semibold active:text-fg";

/** What the note says, in colour: only a success is green, and only it gets the check. */
const NOTE_INK: Record<TileState, string> = { idle: "text-sub", running: "text-fg", done: "text-ok", failed: "text-bad" };

/**
 * Car Mode's Deck screen: eight big tiles filling the screen, and under them one button for each
 * page of the deck: named while the names fit, and otherwise a dot each, with the open page's name
 * and number beside them. It has no greeting, no recent row and no mini player.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const pages = pageNames(deck);
  const page = pageIndex(deck);
  const named = namesFit(pages, ROW - (more > 0 ? MORE : 0));
  const first = named ? 0 : Math.max(0, Math.min(page - Math.floor(MAX_DOTS / 2), pages.length - MAX_DOTS));
  const drawn = named ? pages : pages.slice(first, first + MAX_DOTS);

  return (
    <div className="flex h-full flex-col overflow-hidden px-9 pt-3.5">
      <div className="grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-2.5">
        {shown.map((tile, index) => {
          const state = tileState(tile);
          const note = tileNote(tile);
          return (
            <button
              key={`${tile.id}-${index}`}
              type="button"
              // A tile that needs a full hold never runs on a plain press: it runs once the hold
              // lasts. The tile says so in words instead.
              onClick={tile.hold ? undefined : () => actions.runTile(tile.id)}
              {...holdProps(tile, actions)}
              data-focus={focus?.index === index || undefined}
              className="relative flex min-w-0 flex-col overflow-hidden rounded-[10px] p-3.5 text-left text-[20px] leading-[1.15] font-extrabold tracking-[-0.3px] text-tile-ink outline-offset-2 outline-fg active:brightness-125 data-focus:outline-4"
              style={{ backgroundImage: gradientOf(index) }}
            >
              <span className="line-clamp-2 max-w-full shrink-0 break-words">{tile.label}</span>
              {state === "idle" && note && <small className="mt-1.5 block text-[16px] font-bold tracking-normal">{note}</small>}
              {/* The note lies over the tile's foot and takes no room, so nothing moves when it comes. */}
              {state !== "idle" && (
                <span
                  data-buddy-spot
                  data-buddy-at="above"
                  className={`absolute bottom-3 left-3.5 z-[1] inline-flex h-[30px] max-w-[calc(100%-28px)] items-center gap-[4px] rounded-[15px] bg-bk px-3 text-[16px] font-bold tracking-normal ${NOTE_INK[state]}`}
                >
                  {state === "done" && <Icon name="check" />}
                  <span className="truncate leading-[normal]">{note}</span>
                </span>
              )}
              <Icon
                name={tile.icon}
                className="absolute -right-2.5 -bottom-3 text-[88px] rotate-[20deg] opacity-[0.92] [stroke-width:1.4] drop-shadow-tile-glyph"
              />
            </button>
          );
        })}
      </div>
      <div role="group" aria-label="Deck pages" className="flex h-12 shrink-0 items-center justify-center">
        {drawn.map((name, row) => {
          const index = first + row;
          const open = index === page;
          return (
            <button
              key={`${name}-${index}`}
              type="button"
              data-press="tint"
              aria-label={named ? undefined : name}
              aria-current={open ? "page" : undefined}
              onClick={() => actions.showDeckPage(index)}
              className={`${PAGE} ${named ? "px-3" : ""} ${open ? "text-fg" : "text-faint"}`}
            >
              <i className={`h-1.5 flex-none rounded-full ${open ? "w-[18px] bg-fg" : "w-1.5 bg-control"}`} />
              {named && <span>{name}</span>}
            </button>
          );
        })}
        {!named && page >= 0 && (
          <span className="flex min-w-0 gap-2 pl-2 text-[17px] font-semibold">
            <span className="min-w-0 truncate">{pages[page]}</span>
            <span className="shrink-0 text-sub">{`${page + 1} of ${pages.length}`}</span>
          </span>
        )}
        {more > 0 && <span className="shrink-0 pl-4 text-[17px] font-semibold text-sub">{`+${more} more`}</span>}
      </div>
    </div>
  );
}
