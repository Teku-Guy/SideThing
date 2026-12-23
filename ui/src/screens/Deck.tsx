import { DeckTile } from "../components/DeckTile";
import { MiniPlayer } from "../components/MiniPlayer";
import type { Deck, Media } from "../data/types";

/**
 * The Deck screen: the greeting, the page it is on, the tiles of actions, and what ran last,
 * all above the mini player.
 */
export function DeckScreen({ deck, media }: { deck: Deck; media: Media }) {
  const pages = Array.isArray(deck.pages) ? deck.pages : [];
  const tiles = Array.isArray(deck.tiles) ? deck.tiles : [];
  const recent = Array.isArray(deck.recent) ? deck.recent : [];
  // An index that is missing, odd or past the end marks nothing, rather than the wrong chip.
  const page = Number.isInteger(deck.page) ? Math.max(0, Math.min(deck.page, pages.length - 1)) : -1;
  // The screen has room for eight tiles in two rows and four recent runs. More than that is a
  // design that does not exist yet, so the extra ones are left off instead of pushing the row
  // of chips under the mini player.
  const shown = tiles.slice(0, 8);
  const ran = recent.slice(0, 4);

  return (
    <div className="relative h-full overflow-hidden px-7 pt-2.5">
      {/* line-height: normal, as the prototype has it, so each line sits where the picture does. */}
      <div className="leading-[normal]">
        {/* overflow-hidden here is what keeps the row the width it is given: the greeting inside
            is allowed to be longer than the space, and the chips beside it never give way. */}
        <div className="mt-1 mb-3 flex items-center justify-between gap-3 overflow-hidden">
          <div className="min-w-0 flex-1 truncate text-[22px] font-extrabold tracking-[-0.5px]">
            {deck.greeting}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {pages.map((name, index) => (
              <button
                key={`${name}-${index}`}
                type="button"
                aria-current={index === page ? "true" : undefined}
                className={`h-12 shrink-0 rounded-full px-[18px] text-[15px] font-semibold whitespace-nowrap ${
                  index === page ? "bg-fg text-ink" : "bg-tile shadow-tile"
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
            <DeckTile key={`${tile.id}-${index}`} tile={tile} index={index} />
          ))}
        </div>
        <div className="mt-4 mb-2 truncate text-[14px] font-bold tracking-[1.4px] text-sub uppercase">
          Recently run
        </div>
        <div className="flex gap-2 overflow-hidden">
          {ran.map((name, index) => (
            <button
              key={`${name}-${index}`}
              type="button"
              className="h-12 shrink-0 rounded-full bg-tile px-[18px] text-[15px] font-semibold whitespace-nowrap shadow-tile"
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <MiniPlayer media={media} />
    </div>
  );
}
