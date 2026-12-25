import { oneLineNote } from "../../components/lines";
import { Icon } from "../../components/Icon";
import { pageCount, pageIndex, pageNames, tileState, tilesToShow, type TileState } from "../../data/deck";
import type { Deck as DeckData } from "../../data/types";
import { moreOf } from "../../data/words";
import { holdProps } from "../../moments/holdProps";
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";

/**
 * The knob for what its tile is doing. The note under the name says the same in words. One that ran
 * gets a ring of the accent; one that failed is filled, so the two never look alike.
 */
const KNOB: Record<TileState, string> = {
  idle: "text-fg shadow-knob",
  running: "border border-fg text-fg shadow-knob",
  done: "border border-acc text-acc shadow-knob-ok",
  failed: "bg-bad text-ink shadow-knob",
};
const NOTE: Record<TileState, string> = {
  idle: "font-medium text-sub",
  running: "font-medium text-fg",
  done: "font-medium text-acc",
  failed: "font-bold text-bad",
};

/** The page row's width in px, the widest letters of a name on average, and what its button adds. */
const ROW = 728;
const LETTER = 9;
const AROUND = 40;
/** When the names do not all fit, this many pages are drawn, the open one always among them. */
const MAX_DOTS = 9;

/**
 * The deck's pages, in the band over the knobs: a name each, the open one on a pill. When the names
 * do not all fit, only the open page keeps its name and the others are dots.
 */
function Pages({ deck, actions }: { deck: DeckData; actions: Actions }) {
  const names = pageNames(deck);
  const page = pageIndex(deck);
  const named = names.reduce((sum, name) => sum + Math.max(48, [...name].length * LETTER + AROUND), 0) <= ROW;
  const first = named ? 0 : Math.max(0, Math.min(page - Math.floor(MAX_DOTS / 2), names.length - MAX_DOTS));
  return (
    <div role="group" aria-label="Deck pages" className="absolute inset-x-9 top-1 flex h-12 justify-center">
      {names.slice(first, named ? undefined : first + MAX_DOTS).map((name, place) => {
        const index = first + place;
        const isOpen = index === page;
        return (
          <button
            key={index}
            type="button"
            aria-label={name}
            aria-current={isOpen ? "page" : undefined}
            onClick={() => actions.showDeckPage(index)}
            className={`grid h-12 min-w-12 place-items-center px-1 text-[15px] font-semibold active:text-acc ${isOpen ? "min-w-0 text-fg" : "shrink-0 text-sub"}`}
          >
            {named || isOpen ? (
              <span className={`max-w-full truncate rounded-full px-4 py-1.5 ${isOpen ? "bg-fg/14" : ""}`}>{name}</span>
            ) : (
              <span aria-hidden="true" className="size-2.5 rounded-full bg-sub" />
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Vinyl's Deck screen: the names of the pages when there is more than one, and two rows of round
 * knobs, each a gradient face with its icon on it, the name underneath, and a quiet line for what
 * ran or for a control that needs a full hold.
 */
export function Deck({ deck, actions, focus }: ScreenProps) {
  const { shown, more } = tilesToShow(deck);
  const paged = pageCount(deck) > 1;

  return (
    // line-height: normal, as the slice has it, so each line sits where the picture does.
    <div className={`relative flex h-full flex-col overflow-hidden px-9 leading-[normal] ${paged ? "pt-16" : "justify-center pt-2"}`}>
      {paged && <Pages deck={deck} actions={actions} />}
      <div data-parts className="grid grid-cols-4 gap-y-[18px]">
        {shown.map((tile, index) => {
          const state = tileState(tile);
          const tooShort = focus?.index === index && focus.tooShort === true;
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
                style={state === "failed" ? undefined : { backgroundImage: "var(--st-knob-face)" }}
                data-buddy-spot={state !== "idle" || undefined}
                // Beside the knob: over it are the pages, or the names of the row above. The last
                // knob of a row has the edge of the screen on its right.
                data-buddy-at={index % 4 === 3 ? "left" : "right"}
              >
                <Icon name={tile.icon} />
              </span>
              {/* The name is one line of its own, and the note the line under it, so a long name
                  trails off rather than pushing the rows apart. The note's line is there even when
                  it is empty, so the grid stays where it is when a tile runs. */}
              <span className="w-full">
                <span className="block truncate">{tile.label}</span>
                <span className={`flex h-[17px] items-center justify-center gap-1 text-[14px] ${tooShort ? "font-bold text-fg" : NOTE[state]}`}>
                  {(state === "done" || state === "failed") && <Icon name={state === "done" ? "check" : "alert"} className="text-[16px]" />}
                  <span className="min-w-0 truncate">{oneLineNote(tile)}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {more > 0 && <div className="absolute right-9 bottom-1.5 text-[15px] font-semibold text-sub">{moreOf(more, "tile")}</div>}
    </div>
  );
}
