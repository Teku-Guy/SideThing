import { Icon } from "../../components/Icon";
import { DECK_TILES, pageCount, pageIndex, pageNames, tileNote, tileState, tilesToShow, type TileState } from "../../data/deck";
import { moreOf } from "../../data/words";
import type { Deck as DeckData, DeckTile } from "../../data/types";
import { holdProps } from "../../moments/holdProps";
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";
import { CARD, GpuCard, LABEL, MusicCard, TimerCard } from "./MiniCard";

/** The glyph colour per square, as whole class names so the build can see them. */
const INKS = [
  "text-tile-1-ink",
  "text-tile-2-ink",
  "text-tile-3-ink",
  "text-tile-4-ink",
  "text-tile-5-ink",
  "text-tile-6-ink",
  "text-tile-7-ink",
  "text-tile-8-ink",
] as const;

/** The colour of the note under a name: a tile that failed must never look like one that ran. */
const NOTES: Record<TileState, string> = {
  idle: "font-medium text-sub",
  running: "font-bold text-acc",
  done: "font-bold text-ok",
  failed: "font-bold text-bad",
};

/**
 * One bento tile: a tinted square with its glyph, the name under it, and a note that always has its
 * line. One that failed has a warning sign in its corner, and its whole card is edged and tinted.
 */
function Tile({ tile, index, actions, focused, tooShort }: { tile: DeckTile; index: number; actions: Actions; focused: boolean; tooShort: boolean }) {
  const state = tileState(tile);
  const failed = state === "failed";
  return (
    <button
      type="button"
      // A tile that needs a full hold never runs on a plain press: it runs once the hold lasts.
      onClick={tile.hold ? undefined : () => actions.runTile(tile.id)}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      className={`relative flex min-w-0 flex-col justify-between overflow-hidden rounded-look border pt-3.5 pr-2.5 pb-3 pl-4 text-left text-[16px] leading-[1.2] font-bold outline-offset-2 outline-acc active:bg-chip data-focus:outline-3 ${
        failed ? "border-bad bg-card bg-linear-to-b from-bad/12 to-bad/12 inset-ring-1 inset-ring-bad" : "border-fg/6 bg-card shadow-card"
      }`}
    >
      {failed && <Icon name="alert" className="absolute top-3 right-3 text-[30px] text-bad" />}
      <span
        aria-hidden="true"
        className={`grid size-[52px] flex-none place-items-center rounded-[16px] text-[26px] ${INKS[index % DECK_TILES] ?? INKS[0]}`}
        // The colour at 18% over the card, from the look's tile tokens, in tile order.
        style={{ backgroundImage: `var(--st-tile-${(index % DECK_TILES) + 1})` }}
      >
        <Icon name={tile.icon} />
      </span>
      {/* The buddy stands on the name of a tile that has run, in the free corner beside the square. */}
      <span className="w-full min-w-0" data-buddy-spot={state !== "idle" || undefined} data-buddy-at="above" data-buddy-shift={0.76}>
        <span className="line-clamp-2 [overflow-wrap:anywhere]">{tile.label}</span>
        <span className={`flex min-h-[19px] items-center gap-1 text-[14px] ${tooShort ? "font-bold text-fg" : NOTES[state]}`}>
          {state === "done" && <Icon name="check" className="flex-none text-[16px]" />}
          {/* Why it failed may take a second line; every other note is short. */}
          <span className={failed ? "line-clamp-2 min-w-0" : "min-w-0 truncate"}>{tileNote(tile)}</span>
        </span>
      </span>
    </button>
  );
}

/** The pages card has room for this many marks. With more pages it shows those around the open one. */
const MARKS = 4;

/**
 * The deck's pages: the name of the open one over a mark for each, the open one's long and in the
 * accent. Each mark's button is as high as the card, so it is easy to hit. Tiles the open page has no
 * room for are counted under the marks. A deck of one page has the card only for that count.
 */
function Pages({ deck, more, actions }: { deck: DeckData; more: number; actions: Actions }) {
  const names = pageNames(deck);
  const page = pageIndex(deck);
  const first = Math.max(0, Math.min(names.length - MARKS, page - 1));
  return (
    <div role="group" aria-label="Deck pages" className={`${CARD} relative min-w-[140px] px-1.5`}>
      <div aria-hidden="true" className={`${LABEL} pointer-events-none absolute inset-x-2 top-3 text-center text-sub`}>
        {names[page] ?? "Pages"}
      </div>
      <div className="flex h-full">
        {(names.length > 1 ? names.slice(first, first + MARKS) : []).map((name, place) => {
          const index = first + place;
          const isOpen = index === page;
          return (
            <button
              key={index}
              type="button"
              aria-label={name}
              aria-current={isOpen ? "page" : undefined}
              onClick={() => actions.showDeckPage(index)}
              data-press="tint"
              className={`flex h-full w-[50px] flex-none items-end justify-center ${more > 0 ? "pb-[38px]" : "pb-[26px]"}`}
            >
              <span aria-hidden="true" className={`h-2.5 rounded-full ${isOpen ? "w-8 bg-acc" : "w-2.5 bg-sub"}`} />
            </button>
          );
        })}
      </div>
      {more > 0 && (
        <div className={`pointer-events-none absolute inset-x-2 text-center text-[14px] font-medium text-sub ${names.length > 1 ? "bottom-2" : "bottom-6"}`}>
          {moreOf(more, "tile")}
        </div>
      )}
    </div>
  );
}

/**
 * Bento's Deck screen: a tray of rounded cards. Eight tiles in a four-by-two grid over a row of
 * small cards: the deck's pages when there is more than one or tiles are left over, what is playing, the timer, and the GPU.
 */
export function Deck({ deck, media, pomodoro, stats, actions, focus, open }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const paged = pageCount(deck) > 1 || more > 0;
  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-2.5 overflow-hidden px-6 pt-2.5 pb-3.5">
      <div className="grid min-h-0 grid-cols-4 grid-rows-2 gap-2.5">
        {shown.map((tile, index) => (
          <Tile
            key={`${tile.id}-${index}`}
            tile={tile}
            index={index}
            actions={actions}
            focused={focus?.index === index}
            tooShort={focus?.index === index && focus.tooShort === true}
          />
        ))}
      </div>
      <div className={`grid min-h-0 gap-2.5 ${paged ? "grid-cols-[auto_minmax(0,1fr)_148px_148px]" : "grid-cols-[1.5fr_1fr_1fr]"}`}>
        {paged && <Pages deck={deck} more={more} actions={actions} />}
        <MusicCard media={media} actions={actions} open={open} />
        <TimerCard pomodoro={pomodoro} open={open} />
        <GpuCard stats={stats} open={open} />
      </div>
    </div>
  );
}
