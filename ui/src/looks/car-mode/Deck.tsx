import { gradientOf } from "../../components/DeckTile";
import { Icon } from "../../components/Icon";
import { pageIndex, pageNames, tileNote, tilesToShow, tileState, type TileState } from "../../data/deck";
import { moreOf } from "../../data/words";
import { holdProps } from "../../moments/holdProps";
import type { ScreenProps } from "../registry";

/** The page row's width in px, less what "+12 more tiles" takes when tiles are left off. */
const ROW = 728;
const MORE = 140;
/** The widest letters of a page name, on average, and what its button adds: the mark and the padding. */
const LETTER = 10;
const AROUND = 52;
/** When the names do not all fit, this many dots are drawn, the open page's always among them. */
const MAX_DOTS = 9;

/** Whether every page's name fits in the row in full. A name cut to a letter or two says nothing. */
const namesFit = (names: string[], room: number) =>
  names.reduce((sum, name) => sum + Math.max(48, [...name].length * LETTER + AROUND), 0) <= room;

const PAGE = "flex h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-[10px] text-[17px] font-semibold active:text-fg";

/** What the note says, in colour: only a success is green. A success gets a check and a failure a warning sign. */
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
          const tooShort = focus?.index === index && focus.tooShort === true;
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
              {state === "idle" && note && (
                // A press that was too short puts the words on the screen's own colour, in the same place.
                <small className={`mt-1.5 block self-start text-[16px] font-bold tracking-normal ${tooShort ? "-mx-2 rounded-lg bg-bk px-2 text-fg" : ""}`}>{note}</small>
              )}
              {/* The note lies over the tile's foot and takes no room, so the name never moves when it comes.
                  Why a tile failed takes up to three lines across the foot, which holds the longest there is, and the glyph makes way for it. */}
              {state !== "idle" && (
                <span
                  data-buddy-spot
                  data-buddy-at="above"
                  // Off the middle, clear of the end of a name on two lines.
                  data-buddy-shift={state === "failed" ? 0.8 : undefined}
                  className={`absolute z-[1] flex items-center bg-bk text-[16px] font-bold tracking-normal ${NOTE_INK[state]} ${
                    state === "failed" ? "inset-x-2 bottom-2 min-h-[50px] gap-1.5 rounded-lg px-2.5 py-1" : "bottom-3 left-3.5 h-[30px] max-w-[calc(100%-28px)] gap-[4px] rounded-[15px] px-3"
                  }`}
                >
                  {state === "done" && <Icon name="check" />}
                  {state === "failed" && <Icon name="alert" className="text-[20px]" />}
                  <span className={state === "failed" ? "line-clamp-3 min-w-0 leading-[1.2] break-words" : "truncate leading-[normal]"}>{note}</span>
                </span>
              )}
              <Icon
                name={tile.icon}
                className={`absolute rotate-[20deg] opacity-[0.92] ${
                  state === "failed" ? "right-3 bottom-[76px] text-[40px]" : "-right-2.5 -bottom-3 text-[88px] [stroke-width:1.4]"
                }`}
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
        {more > 0 && <span className="shrink-0 pl-4 text-[17px] font-semibold text-sub">{moreOf(more, "tile")}</span>}
      </div>
    </div>
  );
}
