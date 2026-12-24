import { Icon } from "../../components/Icon";
import { holdProps } from "../../moments/holdProps";
import type { Deck as DeckData, DeckTile, Media } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/**
 * The quiet line under a knob's name: what came back from the last run, or that the control
 * needs a full hold. A run result reads in the accent, a hold hint in the quiet colour, and both
 * in words, so neither state rests on a colour alone.
 */
function noteOf(tile: DeckTile): { text: string; ran: boolean } | undefined {
  const result = tile.result && tile.result.trim() !== "" ? tile.result : undefined;
  if (result) return { text: result, ran: true };
  if (tile.hold) return { text: "Hold", ran: false };
  return undefined;
}

/**
 * Vinyl's Deck screen: two rows of round knobs, each a gradient face with its icon on it, the
 * name underneath, and a quiet line for what ran or for a control that needs a full hold.
 */
export function Deck({ deck, media: _media, actions, focus }: { deck: DeckData; media: Media; actions: Actions; focus?: Focus }) {
  const tiles = Array.isArray(deck.tiles) ? deck.tiles : [];
  // The screen has room for two rows of four knobs. More than that is a layout that does not
  // exist yet, so the extra ones are left off instead of pushing a third row off the bottom.
  const shown = tiles.slice(0, 8);

  return (
    // line-height: normal, as the slice has it, so each line sits where the picture does.
    <div className="flex h-full flex-col justify-center overflow-hidden px-9 pt-2 leading-[normal]">
      <div className="grid grid-cols-4 gap-y-[18px]">
        {shown.map((tile, index) => {
          const note = noteOf(tile);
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
                className={`grid size-[104px] flex-none place-items-center rounded-full border text-[34px] outline-offset-3 outline-acc group-data-focus:outline-3 ${
                  tile.hold ? "border-dashed" : ""
                } ${note?.ran ? "border-acc text-acc shadow-knob-ok" : "border-line text-fg shadow-knob"}`}
                style={{ backgroundImage: "var(--st-knob-face)" }}
                data-buddy-spot={note?.ran || undefined}
                // On the top row it stands on the knob, so what it says runs over the clear space above;
                // the row below has the names right over it, so there it stands beside the knob.
                data-buddy-at={index < 4 ? "above" : "right"}
              >
                <Icon name={tile.icon} />
              </span>
              {/* The name is one line of its own, and the note the line under it, so a long name
                  trails off rather than pushing the rows apart. */}
              <span className="w-full">
                <span className="block truncate">{tile.label}</span>
                {note && (
                  <span
                    className={`block truncate text-[14px] font-medium ${note.ran ? "text-acc" : "text-sub"}`}
                  >
                    {note.text}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
