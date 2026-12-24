import { listOf, textOf } from "./odd";
import type { Deck, DeckTile } from "./types";
import { DIDNT_WORK, DONE, HOLD_TO_RUN, WORKING } from "./words";

/** Every look draws this many tiles at most. `focus.ts` has the same number, and a test holds them together. */
export const DECK_TILES = 8;

/**
 * The tiles of the page that is open, `DECK_TILES` at most, and how many are left off. No tiles is
 * an empty list. `deck.tiles` always holds the open page's tiles, so this reads no page itself. The
 * order is the data's own, because the dial counts tiles by their place in it.
 */
export function tilesToShow(deck: Deck): { shown: DeckTile[]; more: number } {
  const tiles = listOf(deck.tiles);
  const shown = tiles.slice(0, DECK_TILES);
  return { shown, more: tiles.length - shown.length };
}

/** The names of the pages, in order. A page with no name is called by its number: "Page 2". */
export function pageNames(deck: Pick<Deck, "pages">): string[] {
  return listOf(deck.pages).map((page, index) => textOf(page?.name) || `Page ${index + 1}`);
}

/** How many pages the deck has. No list of pages is 0. */
export function pageCount(deck: Pick<Deck, "pages">): number {
  return listOf(deck.pages).length;
}

/** The page that is open, counted from 0. -1 when the index is missing, odd or past the end, so no wrong page is marked. */
export function pageIndex(deck: Pick<Deck, "pages" | "page">): number {
  return Number.isInteger(deck.page) && deck.page >= 0 && deck.page < pageCount(deck) ? deck.page : -1;
}

/** The PC's message on one line, or "" when it is too long to fit under a tile's name. */
function shortMessage(tile: DeckTile): string {
  const message = textOf(tile.message).replace(/\s+/g, " ");
  return [...message].length <= NOTE_MAX ? message : "";
}

export type TileState = "idle" | "running" | "done" | "failed";

/**
 * What a tile is doing, for its styling. Without a status, or with one it does not know, a tile
 * with a result has run and any other is idle.
 */
export function tileState(tile: DeckTile): TileState {
  const { status } = tile;
  if (status === "running" || status === "failed") return status;
  return status === "ok" || textOf(tile.result) !== "" ? "done" : "idle";
}

/** The longest message that fits under a tile's name, in characters. */
export const NOTE_MAX = 24;

/**
 * What to write under a tile's name: "Working…", "Done", why it failed, or "Hold to run" on a tile
 * that needs a hold and has not run. "" when there is nothing to say. Why it failed is the PC's own
 * message when that is short enough to fit, and "Didn't work" when it is longer or there is none.
 */
export function tileNote(tile: DeckTile): string {
  switch (tileState(tile)) {
    case "running":
      return WORKING;
    case "done":
      return DONE;
    case "failed":
      return shortMessage(tile) || DIDNT_WORK;
    case "idle":
      return tile.hold ? HOLD_TO_RUN : "";
  }
}
