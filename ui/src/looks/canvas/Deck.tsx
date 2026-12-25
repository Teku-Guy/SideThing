import { Icon } from "../../components/Icon";
import { pageIndex, pageNames, tileNote, tilesToShow, tileState } from "../../data/deck";
import { holdProps } from "../../moments/holdProps";
import type { DeckTile } from "../../data/types";
import { moreOf } from "../../data/words";
import type { ScreenProps } from "../registry";

const MARK = "absolute top-[14px] right-[14px] grid size-6 place-items-center rounded-full text-[16px]";

/**
 * One frosted tile of Canvas's deck: the icon at the top of the tile, the name at the bottom, a
 * quiet line under the name that says what the tile is doing or needs, and in the corner a mint
 * check once it has run or a warning mark if it failed. While it runs the whole tile is brighter,
 * with a bright edge and three dots in the corner. `onRun` is the screen's action for this
 * tile; a tile that needs a hold never runs on a plain press: it runs once the hold lasts.
 */
function Tile({
  tile,
  onRun,
  actions,
  focused,
  tooShort,
}: {
  tile: DeckTile;
  onRun?: () => void;
  actions: ScreenProps["actions"];
  focused: boolean;
  tooShort: boolean;
}) {
  const state = tileState(tile);
  const done = state === "done";
  const running = state === "running";
  const failed = state === "failed";
  return (
    <button
      type="button"
      onClick={tile.hold ? undefined : onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      className={`relative flex min-w-0 flex-col justify-between rounded-look border p-4 text-left text-[17px] leading-[1.15] font-bold backdrop-blur-[20px] outline-offset-3 outline-acc active:bg-fg/35 data-focus:outline-4 ${
        running ? "border-fg bg-fg/24 in-[[data-mode=light]]:bg-fg/8" : "border-frost-line bg-frost"
      }`}
    >
      <Icon name={tile.icon} className="text-[34px]" />
      {/* The marks are pictures: the line under the name says the same in words. */}
      {done && (
        <span aria-hidden="true" className={`${MARK} bg-done text-done-ink`}>
          <Icon name="check" />
        </span>
      )}
      {running && (
        <span aria-hidden="true" data-canvas-running className={`${MARK} bg-fg text-bk`}>
          <span className="flex gap-[3px]">
            <i className="size-1 rounded-full bg-current" />
            <i className="size-1 rounded-full bg-current" />
            <i className="size-1 rounded-full bg-current" />
          </span>
        </span>
      )}
      {failed && (
        <span aria-hidden="true" className={`${MARK} bg-warn font-extrabold text-bk`}>
          !
        </span>
      )}
      <span
        data-buddy-spot={state !== "idle" || undefined}
        data-buddy-at={done ? "above" : undefined}
        data-buddy-shift={done ? 0.75 : undefined}
        className="min-w-0"
      >
        {/* Both lines come from data and can be longer than the tile: `truncate` keeps the tiles
            beside it where they are. The second line keeps its height when it is empty, and why a
            tile failed may take two lines: then the name moves up into the empty middle. */}
        <span className="block truncate">{tile.label}</span>
        <span
          className={`mt-0.5 text-[14px] ${
            failed ? "line-clamp-2 min-h-[17px] leading-[17px] font-bold break-words text-warn" : `block h-[17px] truncate ${running || tooShort ? "font-bold text-fg" : "font-medium text-sub"}`
          }`}
        >
          {tileNote(tile)}
        </span>
      </span>
    </button>
  );
}

/** The row has room for this many dots. With more pages it draws the ones round the open page. */
const MAX_DOTS = 7;

/**
 * How far a page's dot is drawn from the middle of its 48 px button, in px. The dots stand closer
 * together than the buttons do, and never more than 12 px off, so a finger on a dot is well
 * inside its own button.
 */
function dotShift(index: number, count: number): number {
  const nearer = count > 1 ? Math.min(12, 24 / (count - 1)) : 0;
  return ((count - 1) / 2 - index) * nearer;
}

/**
 * Canvas's Deck screen: the tiles of actions laid straight on the picture in two frosted rows of
 * four, with the page dots under them. When there are more pages than dots, the open page's name
 * and number stand beside them. No greeting, no recent runs and no mini player: the slice
 * has none of those.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const page = pageIndex(deck);
  const pages = pageNames(deck);
  const first = Math.max(0, Math.min(page - Math.floor(MAX_DOTS / 2), pages.length - MAX_DOTS));
  const dots = pages.slice(first, first + MAX_DOTS);

  return (
    <div className="flex h-full flex-col px-8">
      <div className="mt-2 grid min-h-0 flex-1 grid-cols-4 grid-rows-2 gap-3">
        {shown.map((tile, index) => (
          <Tile key={`${tile.id}-${index}`} tile={tile} onRun={() => actions.runTile(tile.id)} actions={actions} focused={focus?.index === index} tooShort={focus?.index === index && focus.tooShort === true} />
        ))}
      </div>
      {/* Each dot is a button, much larger than it looks. The wide one is the page in view. */}
      <div role="group" aria-label="Deck pages" className="relative flex h-12 flex-none items-center justify-center">
        {pages.length > MAX_DOTS && page >= 0 && (
          <span className="absolute left-0 flex max-w-[190px] gap-2 text-[14px] font-bold">
            <span className="min-w-0 truncate">{pages[page]}</span>
            <span className="flex-none text-sub tabular-nums">{`${page + 1} of ${pages.length}`}</span>
          </span>
        )}
        {dots.map((name, place) => {
          const index = first + place;
          return (
            <button
              key={`${name}-${index}`}
              type="button"
              aria-label={name}
              aria-current={index === page ? "true" : undefined}
              onClick={() => actions.showDeckPage(index)}
              className="group grid size-12 place-items-center"
            >
              <span
                className={`h-2 rounded-full group-active:bg-fg ${index === page ? "w-6 bg-fg" : "w-2 bg-fg/60"}`}
                style={{ transform: `translateX(${dotShift(place, dots.length)}px)` }}
              />
            </button>
          );
        })}
        {more > 0 && <span className="absolute right-0 text-[14px] font-bold text-sub">{moreOf(more, "tile")}</span>}
      </div>
    </div>
  );
}
