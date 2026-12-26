import type { IconName } from "../components/Icon";
import { readingOf } from "../data/clock";
import { DECK_TILES, splitPages } from "../data/deck";
import { known, listOf } from "../data/odd";
import { DEFAULT_MINUTES, inSession, LONGEST_BLOCK_MIN } from "../data/pomodoro";
import type { Deck, DeckTile, Engine, FocusTally, Gpu, LinkReason, LinkState, Media, Phase, PomodoroTimer, Reading, SampleData, Stats, TimerKind, TimerState } from "../data/types";
import { setupTimer } from "./timer";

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
  next: true, pause: true, play: true, skip: true, stop: true, reset: true, vol: true, pc: true, check: true, alert: true, settings: true,
};
const LINKS: Record<LinkState, true> = { ok: true, connecting: true, pairing: true, attention: true, unreachable: true, off: true };
const REASONS: Record<LinkReason, true> = { not_paired: true, paired_elsewhere: true, agent_unavailable: true, pairing_failed: true, device_storage: true };
const TIMER_STATES: Record<TimerState, true> = { setup: true, running: true, paused: true, summary: true };
const TIMER_KINDS: Record<TimerKind, true> = { countdown: true, stopwatch: true };
const ENDINGS: Record<"timeUp" | "stopwatch", true> = { timeUp: true, stopwatch: true };
/** The most rounds counted. */
export const MAX_ROUNDS = 9999;
/** For a tile whose icon is missing or not one of ours. */
const PLAIN_ICON: IconName = "pc";

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const fields = (value: unknown): Fields => (isObject(value) ? value : {});
/** The first entries of a list. `Array.from` also fills a hole in it, which `map` would skip. */
const list = (value: unknown): unknown[] => Array.from(listOf(value as readonly unknown[] | undefined).slice(0, MAX_ITEMS));
const text = (value: unknown): string => (typeof value === "string" ? value.slice(0, MAX_TEXT) : "");

/** One of the names in `names`, or undefined. */
const oneOf = <Name extends string>(names: Record<Name, true>, value: unknown): Name | undefined =>
  typeof value === "string" && Object.hasOwn(names, value) ? (value as Name) : undefined;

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

/** A cover's path as the core writes it. It goes into a style, so nothing else may pass. */
export const isCoverPath = (value: unknown): value is string => typeof value === "string" && /^\/art\/[0-9a-f]{16}$/.test(value);

function media(value: unknown): Media {
  const from = fields(value);
  const volume = from.volumeKnown === false ? undefined : reading(from.volume, 0, 1);
  return {
    title: text(from.title),
    artist: text(from.artist),
    device: text(from.device),
    app: text(from.app),
    positionSec: amount(from.positionSec),
    durationSec: amount(from.durationSec),
    playing: from.playing === true,
    volume: volume ?? 0,
    ...(volume === undefined && { volumeKnown: false }),
    output: text(from.output),
    ...(isCoverPath(from.art) && { art: from.art }),
  };
}

/** A whole number of rounds, from `low` up. */
const rounds = (value: unknown, low: number): number => Math.floor(reading(value, low, MAX_ROUNDS) ?? low);
const phaseOf = (value: unknown): Phase => (value === "break" ? "break" : "work");

/**
 * A length in minutes, in the core's range, not in the dial's or in its steps: a phase of 52 minutes
 * or of 4 hours stays one. 0 when it is not known, never a guess.
 */
function minutes(value: unknown): number {
  const known = measured(value, LONGEST_BLOCK_MIN);
  return known ? Math.max(1, known) : 0;
}

/** The tally, or nothing when it says nothing. */
function tallyOf(value: unknown): FocusTally | undefined {
  if (!isObject(value)) return undefined;
  const from = fields(value);
  const whole = (one: unknown) => Math.floor(amount(one));
  const tally = { todayMin: whole(from.todayMin), todayRounds: whole(from.todayRounds), weekMin: whole(from.weekMin), weekRounds: whole(from.weekRounds) };
  return tally.weekMin > 0 || tally.weekRounds > 0 || tally.todayMin > 0 || tally.todayRounds > 0 ? tally : undefined;
}

function pomodoro(value: unknown): PomodoroTimer {
  const timer = timerOf(value);
  const tally = tallyOf(fields(value).tally);
  return tally ? { ...timer, tally } : timer;
}

function timerOf(value: unknown): PomodoroTimer {
  const from = fields(value);
  const state = oneOf(TIMER_STATES, from.state) ?? "setup";
  const [workMin, breakMin] = [minutes(from.workMin), minutes(from.breakMin)];
  const ended = fields(from.summary);
  // Before a session the lengths are what the person sets, so there they always are something.
  const kind = oneOf(TIMER_KINDS, from.kind);
  const setup = setupTimer({ workMin: workMin || DEFAULT_MINUTES.work, breakMin: breakMin || DEFAULT_MINUTES.break, kind });
  if (state === "summary" && isObject(from.summary)) {
    const how = fields(ended.ended);
    const what = oneOf(ENDINGS, how.what);
    return {
      ...setup, state,
      summary: { rounds: rounds(ended.rounds, 0), focusedSec: amount(ended.focusedSec), shownSec: amount(ended.shownSec), ...(what && { ended: { what, sec: amount(how.sec) } }) },
    };
  }
  if (!inSession({ state })) return setup;
  const phase = phaseOf(from.phase);
  const turned = fields(from.turned);
  return {
    ...(kind && { kind }),
    workMin,
    breakMin,
    state,
    // A countdown and a stopwatch have no break.
    phase: kind ? "work" : phase,
    round: rounds(from.round, 1),
    leftSec: reading(from.leftSec, 0, LONGEST_BLOCK_MIN * 60) ?? 0,
    roundsDone: rounds(from.roundsDone, 0),
    focusedSec: amount(from.focusedSec),
    ranSec: amount(from.ranSec),
    endsAt: state === "running" ? text(from.endsAt) : "",
    // News only while the phase it speaks of runs.
    ...(state === "running" && !kind && turned.to === phase && { turned: { to: phase, round: rounds(turned.round, 1) } }),
    ...(from.confirmStop === true && { confirmStop: true }),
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
    icon: oneOf(ICONS, from.icon) ?? PLAIN_ICON,
    ...((status === "running" || status === "ok" || status === "failed") && { status }),
    ...(message && { message }),
    ...(result && { result }),
    // Anything but a plain "no" asks for the hold: a broken value must not make Shut down one tap away.
    ...(from.hold !== undefined && from.hold !== null && from.hold !== false && { hold: true }),
  };
}

function deck(value: unknown): Deck {
  const from = fields(value);
  const own = Array.isArray(from.tiles) ? list(from.tiles).map(tile) : undefined;
  const listed = list(from.pages).map((one) => ({ name: text(fields(one).name), tiles: list(fields(one).tiles).map(tile) }));
  // More tiles than one screen holds, and no pages to put them on: they get some.
  const given = listed.length === 0 && own && own.length > DECK_TILES ? [{ name: "", tiles: own }] : listed;
  const pages = splitPages(given).slice(0, MAX_ITEMS).map(({ name, tiles }) => ({ name: text(name), tiles }));
  // The open page is still the open one when a page before it became several.
  const page = place(splitPages(given.slice(0, place(from.page, given.length))).length, pages.length);
  return {
    greeting: text(from.greeting),
    pages,
    page,
    // Without a list of its own, the deck shows what the open page holds.
    tiles: own?.slice(0, DECK_TILES) ?? pages[page]?.tiles ?? [],
    recent: list(from.recent).map(text).filter(Boolean),
  };
}

/**
 * Makes complete, valid data out of anything at all: the one door the data comes in by, so that no
 * screen has to expect a missing or an odd value. Every list is a list, every text a text ("" when
 * not known) and every number a finite one inside its range. What the machine measures (the stats) is
 * undefined when it is missing, negative or not a number, never a false 0; a temperature or a token
 * rate is then left out. The volume is 0 with `volumeKnown: false`, the length of a phase that runs is 0, and the
 * track's times and the time left have no way to say so, and are 0. A deck page with more tiles than
 * a screen shows becomes several. The time of day (`clock`) is left out unless it is a moment and a zone that can be. Data that is already valid comes out equal to what went in.
 */
export function normalise(input: unknown): SampleData {
  const from = fields(input);
  // Only a PC that is on sends these, so with any of them there it is on unless told otherwise.
  const pcOn = typeof from.pcOn === "boolean" ? from.pcOn : isObject(from.media) || isObject(from.stats) || isObject(from.deck);
  const said = oneOf(LINKS, from.link);
  // A link that says something else than `pcOn` is dropped: the two never disagree on a screen.
  const link = said !== undefined && (said === "ok") === pcOn ? said : undefined;
  const linkReason = link === "attention" ? oneOf(REASONS, from.linkReason) : undefined;
  const staleSec = measured(from.staleSec);
  // A time with a part missing or out of range is no time: better none than a wrong one.
  const clock = readingOf(from.clock);
  return {
    pcOn,
    ...(link && { link }),
    ...(linkReason && { linkReason }),
    ...(staleSec !== undefined && { staleSec: Math.floor(staleSec) }),
    ...(clock && { clock }),
    media: media(from.media),
    pomodoro: pomodoro(from.pomodoro),
    stats: stats(from.stats),
    deck: deck(from.deck),
  };
}
