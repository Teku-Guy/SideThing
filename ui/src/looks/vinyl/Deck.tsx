import { Icon } from "../../components/Icon";
import { tileNote, tileState, tilesToShow, type TileState } from "../../data/deck";
import { holdProps } from "../../moments/holdProps";
import type { Deck as DeckData, Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** The knob's edge and glyph for what its tile is doing. The note under the name says the same in words. */
const KNOB: Record<TileState, string> = {
  idle: "text-fg shadow-knob",
  running: "border border-fg text-fg shadow-knob",
  done: "border border-acc text-acc shadow-knob-ok",
  failed: "border-2 border-bad text-bad shadow-knob",
};
const NOTE: Record<TileState, string> = { idle: "text-sub", running: "text-fg", done: "text-acc", failed: "text-bad" };

/**
 * Vinyl's Deck screen: two rows of round knobs, each a gradient face with its icon on it, the
 * name underneath, and a quiet line for what ran or for a control that needs a full hold.
 */
export function Deck({ deck, media: _media, actions, focus }: { deck: DeckData; media: Media; actions: Actions; focus?: Focus }) {
  const { shown, more } = tilesToShow(deck);

  return (
    // line-height: normal, as the slice has it, so each line sits where the picture does.
    <div className="relative flex h-full flex-col justify-center overflow-hidden px-9 pt-2 leading-[normal]">
      <div data-parts className="grid grid-cols-4 gap-y-[18px]">
        {shown.map((tile, index) => {
          const state = tileState(tile);
          const edge = state !== "idle" ? "" : tile.hold ? "border-2 border-dashed border-fg/45" : "border border-line";
          return (
            <button
              key={`${tile.id}-${index}`}
              type="button"
              // A control that needs a full hold never runs on a plain press: it runs once the
              // hold lasts.
              onClick={tile.hold ? undefined : () => actions.runTile(tile.id)}
              {...holdProps(tile, actions)}
              data-focus={focus?.index === index || undefined}
              aria-label={tile.hold ? `${tile.label}, hold to run` : undefined}
              className="group flex min-w-0 flex-col items-center gap-[10px] text-center text-[15px] font-semibold"
            >
              <span
                aria-hidden="true"
                className={`grid size-[104px] flex-none place-items-center rounded-full text-[34px] outline-offset-3 outline-fg group-active:border-acc group-active:text-acc group-data-focus:outline-4 ${edge} ${KNOB[state]}`}
                style={{ backgroundImage: "var(--st-knob-face)" }}
                data-buddy-spot={state === "done" || undefined}
                // On the top row it stands on the knob, so what it says runs over the clear space above;
                // the row below has the names right over it, so there it stands beside the knob.
                data-buddy-at={index < 4 ? "above" : "right"}
              >
                <Icon name={tile.icon} />
              </span>
              {/* The name is one line of its own, and the note the line under it, so a long name
                  trails off rather than pushing the rows apart. The note's line is there even when
                  it is empty, so the grid stays where it is when a tile runs. */}
              <span className="w-full">
                <span className="block truncate">{tile.label}</span>
                <span className={`block h-[17px] truncate text-[14px] font-medium ${NOTE[state]}`}>{tileNote(tile)}</span>
              </span>
            </button>
          );
        })}
      </div>
      {more > 0 && <div className="absolute right-9 bottom-2 text-[15px] font-semibold text-sub">{`+${more}`}</div>}
    </div>
  );
}
