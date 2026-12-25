import { DeckTile } from "../../components/DeckTile";
import { holdProps } from "../../moments/holdProps";
import { awayLine } from "../../components/lines";
import { MiniPlayer } from "../../components/MiniPlayer";
import { pageIndex, pageNames, tilesToShow, tileState } from "../../data/deck";
import { moreOf } from "../../data/words";
import type { ScreenProps } from "../registry";

/**
 * The Deck screen: the greeting, the page it is on, the tiles of actions, and what ran last,
 * all above the mini player.
 */
export function DeckScreen({ deck, media, stats, actions, focus, pcOn, link, linkReason, open }: ScreenProps) {
  const pages = pageNames(deck);
  const page = pageIndex(deck);
  const { shown, more } = tilesToShow(deck);
  // A chip of "recently run" runs the tile it names again, so the row lists only what a press can
  // run: tiles of the open page, the only ones `runTile` finds, and none that need a full hold.
  // It has room for four.
  const recent = Array.isArray(deck.recent) ? deck.recent : [];
  const ran = recent.flatMap((label) => deck.tiles.find((tile) => tile.label === label && !tile.hold) ?? []).slice(0, 4);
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
          {more > 0 && <span className="shrink-0 text-[14px] font-bold text-sub">{moreOf(more, "tile")}</span>}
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
              tooShort={focus?.index === index && focus.tooShort}
            />
          ))}
        </div>
        {/* With nothing to run again the heading goes too. The row stays, for the buddy. */}
        <div className={`mt-4 mb-2 text-[14px] font-bold tracking-[1.4px] text-sub uppercase ${ran.length === 0 ? "invisible" : ""}`}>
          Recently run
        </div>
        <div
          role="group"
          aria-label="Recently run"
          className="-my-1 flex h-14 gap-2 overflow-hidden py-1 pr-[84px]"
          data-buddy-spot={hasRun || undefined}
          data-buddy-at="bottom-right"
        >
          {ran.map((tile, index) => (
            <button
              key={`${tile.id}-${index}`}
              type="button"
              onClick={() => actions.runTile(tile.id)}
              className="h-12 min-w-12 truncate rounded-full bg-tile px-[18px] text-[15px] font-semibold whitespace-nowrap shadow-tile active:bg-fg/25"
            >
              {tile.label}
            </button>
          ))}
        </div>
      </div>
      <MiniPlayer
        media={media}
        onToggle={() => actions.togglePlay()}
        actions={actions}
        onOpen={open ? () => open("now") : undefined}
        away={awayLine({ pcOn, link, linkReason }, stats.pc)}
      />
    </div>
  );
}
