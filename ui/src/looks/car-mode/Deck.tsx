import { gradientOf } from "../../components/DeckTile";
import { Icon } from "../../components/Icon";
import { pageIndex, pageNames, tileNote, tilesToShow, tileState, type TileState } from "../../data/deck";
import { holdProps } from "../../moments/holdProps";
import type { ScreenProps } from "../registry";

/** The page row has room for this many 48 px buttons. */
const MAX_PAGES = 12;

/** What the note says, in colour: only a success is green, and only it gets the check. */
const NOTE_INK: Record<TileState, string> = { idle: "text-sub", running: "text-fg", done: "text-ok", failed: "text-bad" };

/**
 * Car Mode's Deck screen: eight big tiles filling the screen, and under them one button for each
 * page of the deck. It has no greeting, no recent row and no mini player.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const pages = pageNames(deck).slice(0, MAX_PAGES);
  const page = pageIndex(deck);

  return (
    <div className="flex h-full flex-col overflow-hidden px-9 pt-3">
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
              className="relative flex min-w-0 flex-col overflow-hidden rounded-[10px] p-3.5 text-left text-[22px] leading-[1.1] font-extrabold tracking-[-0.3px] text-tile-ink outline-offset-2 outline-fg active:brightness-125 data-focus:outline-4"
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
      <div role="group" aria-label="Deck pages" className="flex h-[52px] shrink-0 items-center justify-center gap-2">
        {pages.map((name, index) => (
          <button
            key={`${name}-${index}`}
            type="button"
            aria-current={index === page ? "page" : undefined}
            onClick={() => actions.showDeckPage(index)}
            className={`flex h-12 min-w-12 items-center justify-center gap-2 rounded-[10px] px-3 text-[17px] font-semibold active:bg-chip active:text-fg ${
              index === page ? "text-fg" : "text-faint"
            }`}
          >
            <i className={`h-2 flex-none rounded-full ${index === page ? "w-5 bg-acc" : "w-2 bg-control"}`} />
            <span className="min-w-0 truncate">{name}</span>
          </button>
        ))}
        {more > 0 && <span className="shrink-0 pl-2 text-[17px] font-semibold text-sub">{`+${more} more`}</span>}
      </div>
    </div>
  );
}
