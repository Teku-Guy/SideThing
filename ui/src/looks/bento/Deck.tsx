import { Icon } from "../../components/Icon";
import { DECK_TILES, tileNote, tileState, tilesToShow, type TileState } from "../../data/deck";
import type { DeckTile } from "../../data/types";
import { holdProps } from "../../moments/holdProps";
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";
import { GpuCard, MusicCard, TimerCard } from "./MiniCard";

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

/** One bento tile: a tinted square with its glyph, the name under it, and a note that always has its line. */
function Tile({ tile, index, actions, focused, more }: { tile: DeckTile; index: number; actions: Actions; focused: boolean; more: number }) {
  const state = tileState(tile);
  return (
    <button
      type="button"
      // A tile that needs a full hold never runs on a plain press: it runs once the hold lasts.
      onClick={tile.hold ? undefined : () => actions.runTile(tile.id)}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      className="relative flex min-w-0 flex-col justify-between overflow-hidden rounded-look border border-fg/6 bg-card px-4 pt-3.5 pb-3 text-left text-[16px] leading-[1.2] font-bold shadow-card outline-offset-2 outline-acc active:bg-chip data-focus:outline-3"
    >
      {more > 0 && <span className="absolute top-3.5 right-3.5 text-[15px] text-sub">{`+${more} more`}</span>}
      <span
        aria-hidden="true"
        className={`grid size-[52px] flex-none place-items-center rounded-[16px] text-[26px] ${INKS[index % DECK_TILES] ?? INKS[0]}`}
        // The colour at 18% over the card, from the look's tile tokens, in tile order.
        style={{ backgroundImage: `var(--st-tile-${(index % DECK_TILES) + 1})` }}
      >
        <Icon name={tile.icon} />
      </span>
      {/* The buddy stands on the name of a tile that has run, in the free corner beside the square. */}
      <span className="w-full min-w-0" data-buddy-spot={state === "done" || undefined} data-buddy-at="above" data-buddy-shift={0.76}>
        <span className="line-clamp-2 [overflow-wrap:anywhere]">{tile.label}</span>
        <span className={`flex h-[19px] items-center gap-1 text-[14px] whitespace-nowrap ${NOTES[state]}`}>
          {state === "done" && <Icon name="check" className="text-[16px]" />}
          {tileNote(tile)}
        </span>
      </span>
    </button>
  );
}

/**
 * Bento's Deck screen: a tray of rounded cards. Eight tiles in a four-by-two grid over three
 * small cards: what is playing, the timer, and the GPU.
 */
export function Deck({ deck, media, pomodoro, stats, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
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
            more={index === shown.length - 1 ? more : 0}
          />
        ))}
      </div>
      <div className="grid min-h-0 grid-cols-[1.5fr_1fr_1fr] gap-2.5">
        <MusicCard media={media} actions={actions} />
        <TimerCard pomodoro={pomodoro} />
        <GpuCard stats={stats} />
      </div>
    </div>
  );
}
