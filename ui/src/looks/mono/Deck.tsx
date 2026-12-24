import { Icon } from "../../components/Icon";
import { holdProps } from "../../moments/holdProps";
import type { Deck as DeckData, DeckTile, Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/**
 * One tile of Mono's deck: the icon, the name, and one line under it for what happened
 * or for a tile that only runs after a full hold. Mono has no fills, so the tiles are
 * separated by hairlines instead of panels.
 */
function Tile({
  tile,
  index,
  onRun,
  actions,
  focused,
}: {
  tile: DeckTile;
  index: number;
  onRun: () => void;
  actions: Actions;
  focused: boolean;
}) {
  const label = typeof tile.label === "string" ? tile.label.trim() : "";
  const result = typeof tile.result === "string" && tile.result.trim() !== "" ? tile.result.trim() : undefined;
  // With no name to read, the tile shows only its icon, so the name moves into the aria-label.
  const fallback = typeof tile.id === "string" && tile.id.trim() !== "" ? tile.id.trim() : "Deck action";
  // The hairline rules of the prototype, kept as they are: the last tile of a row has no line
  // on its right, and the bottom row has none under it.
  const edges = `${index % 4 === 3 ? "" : "border-r "}${index >= 4 ? "" : "border-b "}border-rule`;

  return (
    <button
      type="button"
      // A hold tile never runs on a plain press: it runs once the hold lasts.
      onClick={tile.hold ? undefined : onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      aria-label={label === "" ? fallback : undefined}
      className={`flex min-w-0 flex-col items-center justify-center gap-3.5 px-2 ${edges} text-center transition-transform active:scale-95 text-[16px] font-medium text-soft -outline-offset-8 outline-acc data-focus:outline-2`}
      data-buddy-spot={result !== undefined || undefined}
      data-buddy-at="top-right"
    >
      <Icon name={tile.icon} className="text-[32px] text-fg [stroke-width:1.4]" />
      <span className="block max-w-full">
        <span className="block truncate">{label}</span>
        {/* A result is the tile's own news, so it is as bright as the icon; a hold is only a
            hint, so it stays in the look's secondary grey. */}
        {result !== undefined ? (
          <span className="block truncate text-[14px] text-fg">{result}</span>
        ) : tile.hold ? (
          <span className="block truncate text-[14px] text-sub">Hold</span>
        ) : null}
      </span>
    </button>
  );
}

/**
 * Mono's Deck screen: two rows of four actions, held apart by hairlines, and nothing else.
 */
export function Deck({ deck, actions, focus }: { deck: DeckData; media: Media; actions: Actions; focus?: Focus }) {
  const tiles = Array.isArray(deck.tiles) ? deck.tiles : [];
  // The screen has room for eight tiles in two rows and four columns. More than that is a
  // design that does not exist yet, so the extra ones are left off rather than squeezing
  // every tile or pushing the last row past the bottom of the screen.
  const shown = tiles.slice(0, 8);

  return (
    <div className="relative flex h-full flex-col px-12">
      <div className="-mx-5 mt-2.5 grid flex-1 grid-cols-4 grid-rows-[repeat(2,minmax(0,1fr))]">
        {shown.map((tile, index) => (
          <Tile
            key={`${tile.id}-${index}`}
            tile={tile}
            index={index}
            onRun={() => actions.runTile(tile.id)}
            actions={actions}
            focused={focus?.index === index}
          />
        ))}
      </div>
      <div className="h-3.5" />
    </div>
  );
}
