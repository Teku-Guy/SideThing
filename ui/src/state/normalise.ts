import type { IconName } from "../components/Icon";
import { known, listOf } from "../data/odd";
import { clampMinutes, MAX_BLOCK_MIN, MIN_BLOCK_MIN } from "../data/pomodoro";
import type { Deck, DeckPage, DeckTile, Engine, Gpu, Media, Pomodoro, PomodoroBlock, Reading, SampleData, Stats } from "../data/types";

/** The most entries kept of any list of things. The screens decide how many of them to show. */
export const MAX_ITEMS = 64;
/** The most readings kept of a history: the newest. */
export const MAX_HISTORY = 300;
/** The longest text kept. */
export const MAX_TEXT = 500;
/** No amount (gigabytes, watts, tokens a second) and no track position is believed past this. */
export const MAX_AMOUNT = 1e7;

/** Every icon there is. The type makes a forgotten or removed one an error here. */
const ICONS: Record<IconName, true> = {
  mic: true, rec: true, term: true, chip: true, cam: true, lock: true, moon: true, power: true, prev: true,
  next: true, pause: true, play: true, skip: true, reset: true, vol: true, pc: true, check: true, alert: true, settings: true,
};
/** For a tile whose icon is missing or not one of ours. */
const PLAIN_ICON: IconName = "pc";

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const fields = (value: unknown): Fields => (isObject(value) ? value : {});
/** The first entries of a list. `Array.from` also fills a hole in it, which `map` would skip. */
const list = (value: unknown): unknown[] => Array.from(listOf(value as readonly unknown[] | undefined).slice(0, MAX_ITEMS));
const text = (value: unknown): string => (typeof value === "string" ? value.slice(0, MAX_TEXT) : "");

/** A number inside its range, or undefined when it is not one. An endless one is not known either. */
const reading = (value: unknown, low: number, high: number): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : undefined;
const amount = (value: unknown): number => reading(value, 0, MAX_AMOUNT) ?? 0;
/** What the machine measures: undefined, not 0, when it is missing or makes no sense. */
const measured = (value: unknown, high = MAX_AMOUNT): Reading => known(value as Reading, high);

/** A place in a list of `count`: the nearest one there is, 0 when it is not known or the list is empty. */
const place = (value: unknown, count: number): number => Math.floor(reading(value, 0, Math.max(0, count - 1)) ?? 0);

/** The readings that are numbers, the newest ones. One that is not known leaves no gap and no false 0. */
const history = (value: unknown): number[] =>
  listOf(value as readonly unknown[] | undefined)
    .slice(-MAX_HISTORY)
    .flatMap((one) => measured(one, 100) ?? []);

function media(value: unknown): Media {
  const from = fields(value);
  return {
    title: text(from.title),
    artist: text(from.artist),
    device: text(from.device),
    app: text(from.app),
    positionSec: amount(from.positionSec),
    durationSec: amount(from.durationSec),
    playing: from.playing === true,
    volume: reading(from.volume, 0, 1) ?? 0,
    output: text(from.output),
  };
}

function block(value: unknown): PomodoroBlock {
  const from = fields(value);
  return {
    kind: from.kind === "break" ? "break" : "work",
    // In range, but not rounded to the dial's steps: a block of 52 minutes stays one.
    minutes: reading(from.minutes, MIN_BLOCK_MIN, MAX_BLOCK_MIN) ?? clampMinutes(NaN),
  };
}

function pomodoro(value: unknown): Pomodoro {
  const from = fields(value);
  const blocks = list(from.blocks).map(block);
  const { finished } = from;
  const ended = typeof finished === "number" && Number.isInteger(finished) && finished >= 0 && finished < blocks.length;
  return {
    leftSec: reading(from.leftSec, 0, MAX_BLOCK_MIN * 60) ?? 0,
    current: place(from.current, blocks.length),
    blocks,
    running: from.running === true,
    endsAt: text(from.endsAt),
    ...(ended && { finished }),
  };
}

function gpu(value: unknown): Gpu {
  const from = fields(value);
  const tempC = measured(from.tempC, 150);
  return {
    name: text(from.name),
    history: history(from.history),
    load: measured(from.load, 100),
    usedGb: measured(from.usedGb),
    totalGb: measured(from.totalGb),
    watts: measured(from.watts),
    ...(tempC !== undefined && { tempC }),
  };
}

function engine(value: unknown): Engine {
  const from = fields(value);
  const tokensPerSec = measured(from.tokensPerSec);
  const model = text(from.model);
  return { name: text(from.name), running: from.running === true, ...(tokensPerSec !== undefined && { tokensPerSec }), ...(model && { model }) };
}

function stats(value: unknown): Stats {
  const from = fields(value);
  const threads = measured(from.cpuThreads);
  return {
    pc: text(from.pc),
    cpuLoad: measured(from.cpuLoad, 100),
    cpuThreads: threads === undefined ? undefined : Math.round(threads),
    cpuHistory: history(from.cpuHistory),
    ramUsedGb: measured(from.ramUsedGb),
    ramTotalGb: measured(from.ramTotalGb),
    ramHistory: history(from.ramHistory),
    gpus: list(from.gpus).map(gpu),
    engines: list(from.engines).map(engine),
  };
}

function tile(value: unknown, index: number): DeckTile {
  const from = fields(value);
  const { status } = from;
  const message = text(from.message);
  const result = text(from.result);
  return {
    // Without an id of its own it cannot be run, but it still needs one to be drawn.
    id: text(from.id) || `tile-${index + 1}`,
    label: text(from.label),
    icon: typeof from.icon === "string" && Object.hasOwn(ICONS, from.icon) ? (from.icon as IconName) : PLAIN_ICON,
    ...((status === "running" || status === "ok" || status === "failed") && { status }),
    ...(message && { message }),
    ...(result && { result }),
    // Anything but a plain "no" asks for the hold: a broken value must not make Shut down one tap away.
    ...(from.hold !== undefined && from.hold !== null && from.hold !== false && { hold: true }),
  };
}

function deck(value: unknown): Deck {
  const from = fields(value);
  const pages = list(from.pages).map((one): DeckPage => ({ name: text(fields(one).name), tiles: list(fields(one).tiles).map(tile) }));
  const page = place(from.page, pages.length);
  return {
    greeting: text(from.greeting),
    pages,
    page,
    // Without a list of its own, the deck shows what the open page holds.
    tiles: Array.isArray(from.tiles) ? list(from.tiles).map(tile) : (pages[page]?.tiles ?? []),
    recent: list(from.recent).map(text).filter(Boolean),
  };
}

/**
 * Makes complete, valid data out of anything at all: the one door the data comes in by, so that no
 * screen has to expect a missing or an odd value. Every list is a list, every text a text ("" when
 * not known) and every number a finite one inside its range. What the machine measures (the stats) is
 * undefined when it is missing, negative or not a number, never a false 0; a temperature or a token
 * rate is then left out. Volume, track times and the timer have no way to say so, and are 0. Data
 * that is already valid comes out equal to what went in.
 */
export function normalise(input: unknown): SampleData {
  const from = fields(input);
  return {
    // Only a PC that is on sends these, so with any of them there it is on unless told otherwise.
    pcOn: typeof from.pcOn === "boolean" ? from.pcOn : isObject(from.media) || isObject(from.stats) || isObject(from.deck),
    media: media(from.media),
    pomodoro: pomodoro(from.pomodoro),
    stats: stats(from.stats),
    deck: deck(from.deck),
  };
}
