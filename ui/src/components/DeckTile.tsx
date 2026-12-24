import { Icon } from "./Icon";
import type { holdProps } from "../moments/holdProps";
import { tileNote, tileState, type TileState } from "../data/deck";
import type { DeckTile as TileData } from "../data/types";

/** How many gradient squares the look paints, so a long deck wraps round instead of losing them. */
const SQUARES = 8;

/**
 * The square's gradient, from the look: the tile only says which of the eight it is.
 * A tile past the eighth starts at the first again, so it is never left without a colour.
 * Exported because a look that paints whole tiles, not squares, reads the same eight tokens.
 */
export function gradientOf(index: number): string {
  const wanted = Number.isFinite(index) ? Math.trunc(index) : 0;
  return `var(--st-tile-${(Math.max(0, wanted) % SQUARES) + 1})`;
}

/** How the line under the name looks. A failure never looks like a success. */
const NOTES: Record<TileState, string> = {
  idle: "font-medium text-sub",
  running: "font-medium text-sub",
  done: "font-bold text-acc",
  failed: "font-bold text-warn",
};

/**
 * One tile of the deck: a gradient square with its icon, the name, and a line under it for
 * what happened, or for a tile that only runs after a full hold. The line hangs under the name
 * and takes no room, so the name stays in the middle of the tile whether there is one or not.
 * `onRun` is the screen's action for this tile, if it has one. A tile that needs a hold never
 * runs on a plain press: it takes `hold`, and runs once the hold is confirmed.
 * `focused` puts a ring in the text colour round the tile the dial is on: the accent would be lost
 * beside a square of the same colour. Off by default.
 */
export function DeckTile({
  tile,
  index,
  onRun,
  hold,
  focused = false,
}: {
  tile: TileData;
  index: number;
  onRun?: () => void;
  /** From `holdProps(tile, actions)`: lets a tile that asks for a hold be held. */
  hold?: ReturnType<typeof holdProps>;
  focused?: boolean;
}) {
  const state = tileState(tile);
  const note = tileNote(tile);
  return (
    <button
      type="button"
      onClick={tile.hold ? undefined : onRun}
      {...hold}
      data-focus={focused || undefined}
      className="flex min-w-0 items-center gap-3 overflow-hidden rounded-[6px] bg-tile pr-2 text-left text-[16px] leading-[1.2] font-bold shadow-tile outline-offset-3 outline-fg data-focus:outline-4"
    >
      <span
        aria-hidden="true"
        className="grid size-[72px] flex-none place-items-center text-[28px] text-tile-ink shadow-[4px_0_12px_black] shadow-shade/30"
        style={{ backgroundImage: gradientOf(index) }}
      >
        <Icon name={tile.icon} />
      </span>
      <span className="relative min-w-0 flex-1">
        {/* The name wraps to two lines, as the prototype has it: a tile's name is the one text
            on this screen that is meant to break rather than trail off. No `block` class here:
            the clamp sets its own display, and `block` would win and let a long name run off. */}
        <span className="line-clamp-2">{tile.label}</span>
        {/* The line is the tile's own state, so it reads as words, not as a colour. */}
        {note !== "" && (
          <span className={`absolute left-0 -right-2 top-full flex h-[17px] items-center gap-0.5 text-[14px] ${NOTES[state]}`}>
            {state === "failed" && <Icon name="alert" />}
            <span className="truncate">{note}</span>
          </span>
        )}
      </span>
    </button>
  );
}
