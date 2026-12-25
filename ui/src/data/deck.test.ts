import { describe, expect, it } from "vitest";
import { pageCount, pageIndex, pageNames, splitPages, tileNote, tileNoteShort, tileState, tilesToShow } from "./deck";
import { SAMPLE } from "./sample";
import type { Deck, DeckTile } from "./types";

const deck = (over: Partial<Deck> = {}): Deck => ({ ...SAMPLE.deck, ...over });
const tile = (over: Partial<Omit<DeckTile, "status">> & { status?: string } = {}): DeckTile => ({ id: "a", label: "A", icon: "mic", ...over }) as DeckTile;

describe("tilesToShow", () => {
  it("gives the tiles in their own order, and how many are left off", () => {
    expect(tilesToShow(SAMPLE.deck)).toEqual({ shown: SAMPLE.deck.tiles, more: 0 });
    const many = Array.from({ length: 11 }, (_, index) => tile({ id: String(index) }));
    const { shown, more } = tilesToShow(deck({ tiles: many }));
    expect(shown.map((one) => one.id)).toEqual(["0", "1", "2", "3", "4", "5", "6", "7"]);
    expect(more).toBe(3);
  });
  it("survives an empty or missing list", () => {
    expect(tilesToShow(deck({ tiles: [] }))).toEqual({ shown: [], more: 0 });
    expect(tilesToShow(deck({ tiles: undefined as never }))).toEqual({ shown: [], more: 0 });
  });
});

describe("the pages", () => {
  it("are cut to eight tiles each, in order, and left alone when they fit", () => {
    expect(splitPages(SAMPLE.deck.pages)).toEqual(SAMPLE.deck.pages);
    expect(splitPages([{ name: "A", tiles: Array.from({ length: 17 }, (_, i) => i) }, { name: "B", tiles: [] }])).toEqual([
      { name: "A", tiles: [0, 1, 2, 3, 4, 5, 6, 7] }, { name: "A 2", tiles: [8, 9, 10, 11, 12, 13, 14, 15] }, { name: "A 3", tiles: [16] }, { name: "B", tiles: [] },
    ]);
  });
  it("have names, a count and one that is open", () => {
    expect(pageNames(SAMPLE.deck)).toEqual(["Everyday", "Models", "Streaming"]);
    expect(pageCount(SAMPLE.deck)).toBe(3);
    expect(pageIndex(deck({ page: 2 }))).toBe(2);
  });
  it("number a page that has no name", () => {
    expect(pageNames({ pages: [{ name: "Everyday", tiles: [] }, { name: " ", tiles: [] }, undefined as never, {} as never] })).toEqual(["Everyday", "Page 2", "Page 3", "Page 4"]);
  });
  it("mark no page for an odd index, and survive no pages", () => {
    for (const page of [-1, 3, 0.5, Number.NaN, undefined as never]) expect(pageIndex(deck({ page }))).toBe(-1);
    for (const pages of [[], undefined as never]) {
      expect(pageNames({ pages })).toEqual([]);
      expect(pageCount({ pages })).toBe(0);
      expect(pageIndex({ pages, page: 0 })).toBe(-1);
    }
  });
});

describe("tileState and tileNote", () => {
  const says = (over: Parameters<typeof tile>[0]) => [tileState(tile(over)), tileNote(tile(over))];

  it("read the result when there is no status", () => {
    expect(says({})).toEqual(["idle", ""]);
    expect(says({ hold: true })).toEqual(["idle", "Hold to run"]);
    expect(says({ result: "Done" })).toEqual(["done", "Done"]);
    expect(says({ hold: true, result: "Muted" })).toEqual(["done", "Done"]);
  });
  it("read the status first when there is one", () => {
    expect(says({ status: "running", result: "Done" })).toEqual(["running", "Working…"]);
    expect(says({ status: "ok" })).toEqual(["done", "Done"]);
    expect(says({ status: "failed", result: "No answer", hold: true })).toEqual(["failed", "Didn't work"]);
  });
  it("say why a tile failed when that fits, and otherwise only that it did", () => {
    const failed = (message: unknown) => tileNote(tile({ status: "failed", message } as Parameters<typeof tile>[0]));
    expect(failed("  No such\n window ")).toBe("No such window");
    expect(failed("x".repeat(24))).toBe("x".repeat(24));
    for (const odd of ["x".repeat(25), "", "   ", undefined, 7]) expect(failed(odd)).toBe("Didn't work");
    expect(tileNoteShort(tile({ status: "failed", message: "No answer" }))).toBe("Didn't work");
    for (const over of [{}, { hold: true }, { status: "running" }, { status: "ok" }]) expect(tileNoteShort(tile(over))).toBe(tileNote(tile(over)));
    // Only a failure is explained.
    expect(says({ status: "ok", message: "Muted" })).toEqual(["done", "Done"]);
  });
  it("ignore an empty result and a status they do not know", () => {
    expect(says({ result: "  " })).toEqual(["idle", ""]);
    expect(says({ status: "queued" })).toEqual(["idle", ""]);
    expect(says({ status: "queued", result: "Done" })).toEqual(["done", "Done"]);
  });
});
