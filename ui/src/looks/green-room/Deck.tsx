import { DeckTile } from "../../components/DeckTile";
import { holdProps } from "../../moments/holdProps";
import { MiniPlayer } from "../../components/MiniPlayer";
import { pageIndex, pageNames, tilesToShow, tileState } from "../../data/deck";
import type { ScreenProps } from "../registry";

/**
 * The Deck screen: the greeting, the page it is on, the tiles of actions, and what ran last,
 * all above the mini player.
 */
export function DeckScreen({ deck, media, stats, actions, focus, pcOn, open }: ScreenProps) {
  const pages = pageNames(deck);
  const page = pageIndex(deck);
  const { shown, more } = tilesToShow(deck);
  // The row has room for four recent runs.
  const recent = Array.isArray(deck.recent) ? deck.recent : [];
  const ran = recent.slice(0, 4);
  // A chip of "recently run" runs the tile it names. A tile that needs a full hold is left out:
  // it must not run on a plain press, and a chip that matches nothing simply does nothing.
  const runnable = (label: string) => shown.find((tile) => tile.label === label && !tile.hold);
  // The tiles have no free corner, so once one has run the buddy hops to the row that lists it.
  const hasRun = shown.some((tile) => tileState(tile) !== "idle");

  return (
    <div className="relative h-full overflow-hidden px-7 pt-2.5">
      {/* line-height: normal, as the prototype has it, so each line sits where the picture does. */}
      <div className="leading-[normal]">
        {/* overflow-hidden here is what keeps the row the width it is given. A long greeting is cut
            to the space beside the chips. With many pages the chips give way too, but it stays. */}
        <div className="-my-1 mt-0 mb-2 flex items-center justify-between gap-3 overflow-hidden py-1">
          <div className="min-w-[150px] flex-1 truncate text-[22px] font-extrabold tracking-[-0.5px]">
            {deck.greeting}
          </div>
          <div role="group" aria-label="Deck pages" className="flex min-w-0 items-center gap-2">
            {pages.map((name, index) => (
              <button
                key={`${name}-${index}`}
                type="button"
                aria-pressed={index === page}
                onClick={() => actions.showDeckPage(index)}
                className={`h-12 min-w-12 truncate rounded-full ${pages.length > 4 ? "px-3" : "px-[18px]"} text-[15px] font-semibold whitespace-nowrap ${
                  index === page ? "shrink-0 bg-fg text-shade shadow-tile active:opacity-75" : "bg-tile shadow-tile active:bg-fg/25"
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
        {/* What is hidden is said at this end: the buddy stands at the other, on the row below. */}
        <div className="mt-4 mb-2 flex gap-3 text-[14px] font-bold text-sub">
          <span className="tracking-[1.4px] uppercase">Recently run</span>
          {more > 0 && <span>{`+${more} more ${more === 1 ? "tile" : "tiles"}`}</span>}
        </div>
        <div
          role="group"
          aria-label="Recently run"
          className="-my-1 flex gap-2 overflow-hidden py-1 pr-[84px]"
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
                className="h-12 min-w-12 truncate rounded-full bg-tile px-[18px] text-[15px] font-semibold whitespace-nowrap shadow-tile active:bg-fg/25"
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>
      <MiniPlayer
        media={media}
        onToggle={() => actions.togglePlay()}
        actions={actions}
        onOpen={open ? () => open("now") : undefined}
        pcOn={pcOn}
        pc={stats.pc}
      />
    </div>
  );
}
