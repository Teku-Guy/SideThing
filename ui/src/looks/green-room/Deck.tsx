import { DeckTile } from "../../components/DeckTile";
import { holdProps } from "../../moments/holdProps";
import { MiniPlayer } from "../../components/MiniPlayer";
import type { Deck, Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/**
 * The Deck screen: the greeting, the page it is on, the tiles of actions, and what ran last,
 * all above the mini player.
 */
export function DeckScreen({ deck, media, actions, focus }: { deck: Deck; media: Media; actions: Actions; focus?: Focus }) {
  const pages = Array.isArray(deck.pages) ? deck.pages : [];
  const tiles = Array.isArray(deck.tiles) ? deck.tiles : [];
  const recent = Array.isArray(deck.recent) ? deck.recent : [];
  // An index that is missing, odd or past the end marks nothing, rather than the wrong chip.
  const page = Number.isInteger(deck.page) && deck.page >= 0 && deck.page < pages.length ? deck.page : -1;
  // The screen has room for eight tiles in two rows and four recent runs. More than that is a
  // design that does not exist yet, so the extra ones are left off instead of pushing the row
  // of chips under the mini player.
  const shown = tiles.slice(0, 8);
  const ran = recent.slice(0, 4);
  // A chip of "recently run" runs the tile it names. A tile that needs a full hold is left out:
  // it must not run on a plain press, and a chip that matches nothing simply does nothing.
  const runnable = (label: string) => tiles.find((tile) => tile.label === label && !tile.hold);
  // The tiles have no free corner, so once one has run the buddy hops to the row that lists it.
  const hasRun = shown.some((tile) => tile.result !== undefined && tile.result.trim() !== "");

  return (
    <div className="relative h-full overflow-hidden px-7 pt-2.5">
      {/* line-height: normal, as the prototype has it, so each line sits where the picture does. */}
      <div className="leading-[normal]">
        {/* overflow-hidden here is what keeps the row the width it is given: the greeting inside
            is allowed to be longer than the space, and the chips beside it never give way. */}
        <div className="-my-1 mt-0 mb-2 flex items-center justify-between gap-3 overflow-hidden py-1">
          <div className="min-w-0 flex-1 truncate text-[22px] font-extrabold tracking-[-0.5px]">
            {deck.greeting}
          </div>
          <div role="group" aria-label="Deck pages" className="flex shrink-0 items-center gap-2">
            {pages.map((name, index) => (
              <button
                key={`${name}-${index}`}
                type="button"
                aria-pressed={index === page}
                onClick={() => actions.showDeckPage(index)}
                className={`h-12 shrink-0 rounded-full px-[18px] text-[15px] font-semibold whitespace-nowrap ${
                  index === page ? "bg-fg text-shade shadow-tile" : "bg-tile shadow-tile"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        {/* Two rows of 72px, as the prototype, so one tile still leaves the rows below it
            where they are instead of pulling the whole screen up. */}
        <div className="grid grid-cols-4 grid-rows-[repeat(2,72px)] gap-2">
          {shown.map((tile, index) => (
            <DeckTile
              key={`${tile.id}-${index}`}
              tile={tile}
              index={index}
              onRun={() => actions.runTile(tile.id)}
              hold={holdProps(tile, actions)}
              focused={focus?.index === index}
            />
          ))}
        </div>
        <div className="mt-4 mb-2 truncate text-[14px] font-bold tracking-[1.4px] text-sub uppercase">
          Recently run
        </div>
        <div
          role="group"
          aria-label="Recently run"
          className="-my-1 flex gap-2 overflow-hidden py-1"
          data-buddy-spot={hasRun || undefined}
          data-buddy-at="bottom-right"
        >
          {ran.map((name, index) => {
            const tile = runnable(name);
            return (
              <button
                key={`${name}-${index}`}
                type="button"
                onClick={tile ? () => actions.runTile(tile.id) : undefined}
                className="h-12 shrink-0 rounded-full bg-tile px-[18px] text-[15px] font-semibold whitespace-nowrap shadow-tile"
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>
      <MiniPlayer media={media} onToggle={() => actions.togglePlay()} />
    </div>
  );
}
