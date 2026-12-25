import { Icon } from "./Icon";
import type { holdProps } from "../moments/holdProps";
import { tileNote, tileState, type TileState } from "../data/deck";
import type { DeckTile as TileData } from "../data/types";
import { DIDNT_WORK } from "../data/words";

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

/** How many characters surely fit on one line beside the square: of the name (16 px), and of the line under it (14 px). */
const NAME_LINE = 10;
const NOTE_LINE = 11;

/** How many lines a text takes when it breaks between words. A word longer than a line counts as too many. */
function linesOf(text: string, perLine: number): number {
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    if (word.length > perLine) return Infinity;
    const wanted = used === 0 ? word.length : used + 1 + word.length;
    if (wanted > perLine) lines++;
    used = wanted > perLine ? word.length : wanted;
  }
  return lines;
}

/**
 * Why a tile failed, if all of it can be read here: on one line, or on two under a name of one
 * line. A reason cut in the middle says nothing, so otherwise it is "Didn't work".
 */
function fittingNote(name: string, note: string): string {
  const lines = linesOf(note, NOTE_LINE);
  return lines === 1 || (lines === 2 && linesOf(name, NAME_LINE) === 1) ? note : DIDNT_WORK;
}

/**
 * One tile of the deck: a gradient square with its icon, the name, and a line under it for
 * what happened, or for a tile that only runs after a full hold. A name of one line stays in the
 * middle of the tile whether there is a line under it or not. A longer one moves up to make room.
 * `onRun` is the screen's action for this tile, if it has one. A tile that needs a hold never
 * runs on a plain press: it takes `hold`, and runs once the hold is confirmed.
 * `focused` puts a ring in the text colour round the tile the dial is on: the accent would be lost
 * beside a square of the same colour. Off by default. `tooShort` is true for a moment after the dial
 * was only pressed on a tile that asks for a hold: its "Hold to run" then stands out.
 */
export function DeckTile({
  tile,
  index,
  onRun,
  hold,
  focused = false,
  tooShort = false,
}: {
  tile: TileData;
  index: number;
  onRun?: () => void;
  /** From `holdProps(tile, actions)`: lets a tile that asks for a hold be held. */
  hold?: ReturnType<typeof holdProps>;
  focused?: boolean;
  tooShort?: boolean;
}) {
  const state = tileState(tile);
  const told = tileNote(tile);
  const note = state === "failed" ? fittingNote(tile.label, told) : told;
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
      {/* Above the name, room as high as one line of the note keeps the name in the middle. It gives way first. */}
      <span className={`flex h-[72px] min-w-0 flex-1 flex-col justify-center py-1.5 ${note === "" ? "" : "before:min-h-0 before:shrink before:basis-[17px] before:content-['']"}`}>
        {/* The name wraps to two lines, as the prototype has it: a tile's name is the one text
            on this screen that is meant to break rather than trail off. No `block` class here:
            the clamp sets its own display, and `block` would win and let a long name run off. */}
        <span className="line-clamp-2 shrink-0 wrap-anywhere">{tile.label}</span>
        {/* The line is the tile's own state, so it reads as words, not as a colour. */}
        {note !== "" && (
          <span className={`-mr-2 flex shrink-0 items-start gap-0.5 text-[14px] leading-[17px] ${tooShort ? "font-bold text-fg" : NOTES[state]}`}>
            {state === "failed" && <Icon name="alert" className="mt-px shrink-0" />}
            <span className="line-clamp-2">{note}</span>
          </span>
        )}
      </span>
    </button>
  );
}
