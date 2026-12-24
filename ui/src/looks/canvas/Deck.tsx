import { Icon } from "../../components/Icon";
import { holdProps } from "../../moments/holdProps";
import type { DeckTile } from "../../data/types";
import type { ScreenProps } from "../registry";

/**
 * One frosted tile of Canvas's deck: the icon at the top of the tile, the name at the bottom, a
 * quiet line under the name for a tile that only runs after a full hold, and a mint check in the
 * corner for one that has run. `onRun` is the screen's action for this tile; a tile that needs
 * a hold never runs on a plain press: it runs once the hold lasts.
 */
function Tile({
  tile,
  onRun,
  actions,
  focused,
}: {
  tile: DeckTile;
  onRun?: () => void;
  actions: ScreenProps["actions"];
  focused: boolean;
}) {
  const done = tile.result !== undefined && tile.result.trim() !== "";
  // The check in the corner is a picture, so the tile's own words carry what it shows.
  return (
    <button
      type="button"
      onClick={tile.hold ? undefined : onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      aria-label={done ? `${tile.label}: ${tile.result}` : undefined}
      className="relative flex min-w-0 flex-col justify-between rounded-look border border-frost-line bg-frost p-4 text-left text-[17px] leading-[1.15] font-bold backdrop-blur-[20px] outline-offset-3 outline-acc data-focus:outline-3"
    >
      <Icon name={tile.icon} className="text-[34px]" />
      {done && (
        <span
          aria-hidden="true"
          className="absolute top-[14px] right-[14px] grid size-6 place-items-center rounded-full bg-done text-[16px] text-done-ink"
        >
          <Icon name="check" />
        </span>
      )}
      <span
        data-buddy-spot={done || undefined}
        data-buddy-at={done ? "above" : undefined}
        data-buddy-shift={done ? 0.9 : undefined}
        className="min-w-0"
      >
        {/* Both lines come from data and can be longer than the tile: `truncate` keeps the tiles
            beside it where they are. */}
        <span className="block truncate">{tile.label}</span>
        {tile.hold && <span className="mt-0.5 block truncate text-[14px] font-medium text-fg/65">Hold to run</span>}
      </span>
    </button>
  );
}

/**
 * Canvas's Deck screen: the tiles of actions laid straight on the picture in two frosted rows of
 * four, with the page dots under them. No greeting, no recent runs and no mini player: the slice
 * has none of those.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const pages = Array.isArray(deck.pages) ? deck.pages : [];
  // Two rows of four is all the screen has room for; more tiles than that belong to a page the
  // slice does not draw, so the extra ones are left off rather than push the dots off screen.
  const tiles = (Array.isArray(deck.tiles) ? deck.tiles : []).slice(0, 8);
  // A page index that is missing, odd or past the end marks no dot, rather than the wrong one.
  const page = Number.isInteger(deck.page) && deck.page >= 0 && deck.page < pages.length ? deck.page : -1;

  return (
    <div className="flex h-full flex-col px-8">
      <div className="mt-2 grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-3">
        {tiles.map((tile, index) => (
          <Tile key={`${tile.id}-${index}`} tile={tile} onRun={() => actions.runTile(tile.id)} actions={actions} focused={focus?.index === index} />
        ))}
      </div>
      {/* The slice's dots are an indicator, not a control: the wide one is the page in view, and
          it is marked as the current one rather than only coloured. */}
      <div role="group" aria-label="Deck pages" className="flex h-[34px] items-center justify-center gap-[7px]">
        {pages.map((name, index) => (
          <span
            key={`${name}-${index}`}
            aria-current={index === page ? "true" : undefined}
            className={`h-1.5 rounded-full ${index === page ? "w-[18px] bg-fg" : "w-1.5 bg-fg/35"}`}
          />
        ))}
      </div>
    </div>
  );
}
