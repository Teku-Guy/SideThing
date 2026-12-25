/**
 * How the Settings page behaves, with nothing about how it looks. The page is a list of rows.
 * A row of two choices (Mode, Buddies) has nothing to open: a press or a tap switches it. A short
 * row (Always-on, Brightness) changes in place: press it, turn the dial, and the change applies at
 * once. A long row (Look) opens its own page of choices: turn to point, press to choose, and
 * nothing changes until the press. A row that asks first (Reset settings) does nothing on the first
 * press: a later press does it, and back or a turn takes the question away.
 *
 * What the dial changed in place is a try: a press keeps it, and the hardware back undoes it.
 * What a finger changed is meant: it is kept at once, and no kind of back undoes it.
 */
export interface Row {
  id: string;
  label: string;
  /** One plain sentence on what the row does, for the values it stands at. */
  about?(values: Readonly<Record<string, number>>): string;
  /** The choices, in order, as the page writes them. */
  options: readonly string[];
  /**
   * "inline" changes in place and applies at once. "page" opens its own page of choices.
   * "confirm" asks once, and a second press sets the values in `restores`.
   */
  opens: "inline" | "page" | "confirm";
  /** What a "confirm" row sets, by row id. Rows it does not name keep their value. */
  restores?: Readonly<Record<string, number>>;
  /** True when turning past the last choice stops there (Brightness), false when it wraps. */
  clamps?: boolean;
  /**
   * How a choice is written when that depends on the other rows: a buddy's versions have
   * different names for each character. Without it, the page writes `options[option]`.
   */
  says?(option: number, values: Readonly<Record<string, number>>): string;
}

export interface PageState {
  /** The row the dial is on. */
  row: number;
  /** "list": moving between rows. "editing": inside a row, inline or on its own page. */
  mode: "list" | "editing";
  /** On a row's own page, the choice the dial points at. It is not the value until a press. */
  pointer: number;
  /** What the hardware back returns the open row to: its value when it was opened, or the last one set by touch. */
  was: number;
  /** When the question of a row that asks first appeared, in ms on the clock given to `stepPage`. */
  askedAt: number;
  /** How many times the dial turned on the list, so that each turn can bring the row back into view. */
  turns: number;
  /** The end the last of those turns ran into: -1 the top, 1 the bottom, 0 neither. */
  bumped: -1 | 0 | 1;
  /** The chosen option of every row, by the row's id. */
  values: Readonly<Record<string, number>>;
}

export type PageEvent =
  /** The dial turned. */
  | { type: "turn"; steps: number }
  | { type: "press" }
  /** The dial held down. It means the same as a press here, so a slow press is never lost. */
  | { type: "hold" }
  /** The hardware back button. */
  | { type: "back" }
  /** The Back and Done buttons on the screen. They leave, and undo nothing. */
  | { type: "leave" }
  /** A touch on one of the two buttons beside a value that changes in place. */
  | { type: "step"; steps: number }
  /** A touch on a row of the list, or on a choice of a row's own page. */
  | { type: "tapRow"; row: number }
  | { type: "tapOption"; option: number };

/** What the page asks of whoever shows it. `close` means back was pressed on the list. */
export interface PageResult {
  state: PageState;
  close: boolean;
}

export function startPage(rows: readonly Row[], values: Record<string, number>): PageState {
  const safe: Record<string, number> = {};
  for (const row of rows) safe[row.id] = within(values[row.id] ?? 0, row.options.length);
  return { row: 0, mode: "list", pointer: 0, was: 0, askedAt: 0, turns: 0, bumped: 0, values: safe };
}

function within(index: number, count: number): number {
  if (count <= 0 || !Number.isInteger(index)) return 0;
  return Math.max(0, Math.min(count - 1, index));
}

function moved(index: number, steps: number, row: Row): number {
  const count = row.options.length;
  if (count <= 0) return 0;
  if (row.clamps) return within(index + steps, count);
  return (((index + steps) % count) + count) % count;
}

/**
 * How far down the list is scrolled so that a row is wholly in view with one more row on either
 * side of it, where there is one. It moves only when it has to, and always to the top of a row, so
 * the list ends on a whole row too. `whole` is how many rows fit whole, `pitch` a row and its gap.
 */
export function scrollFor(row: number, count: number, scrolled: number, whole: number, pitch: number): number {
  const last = Math.max(0, count - whole);
  const first = Math.max(0, Math.min(last, Math.round(scrolled / pitch)));
  const highest = Math.max(0, row - 1);
  const lowest = Math.min(count - 1, row + 1) - whole + 1;
  return Math.min(highest, Math.max(lowest, first)) * pitch;
}

/** Whether a row is a switch: two choices that change in place, so one press goes to the other. */
export function isSwitch(row: Row): boolean {
  return row.opens === "inline" && row.options.length === 2;
}

/** Whether a "confirm" row would change anything. */
export function hasWork(row: Row, values: PageState["values"]): boolean {
  return restored(values, row) !== values;
}

/** How long the question of a "confirm" row must have stood before a press answers it: a fast double press must not. */
export const CONFIRM_AFTER_MS = 500;

/** The values with a "confirm" row's own put in, or the same object when they are there already. */
function restored(values: PageState["values"], row: Row): PageState["values"] {
  const entries = Object.entries(row.restores ?? {});
  return entries.every(([id, index]) => values[id] === index) ? values : { ...values, ...row.restores };
}

/** How many choices a row's own page shows at once: two rows of four cards. */
export const GROUP_SIZE = 8;

export function groupCount(count: number): number {
  return Math.max(1, Math.ceil(count / GROUP_SIZE));
}

/** Which group of eight a row's own page shows: the one holding the pointer. */
export function groupOf(pointer: number, count: number): number {
  return Math.floor(within(pointer, count) / GROUP_SIZE);
}

/**
 * How far to turn so the pointer lands on the same place in the next or previous group, round
 * and round. A shorter last group takes its last choice instead.
 */
export function groupTurn(pointer: number, count: number, way: 1 | -1): number {
  const groups = groupCount(count);
  const from = within(pointer, count);
  const group = (groupOf(from, count) + way + groups) % groups;
  return within(group * GROUP_SIZE + (from % GROUP_SIZE), count) - from;
}

/** `now` is a clock in ms. It matters only to a row that asks first. */
export function stepPage(rows: readonly Row[], state: PageState, event: PageEvent, now: number = performance.now()): PageResult {
  const stay = (next: PageState): PageResult => ({ state: next, close: false });
  const row = rows[state.row];
  if (!row) return stay(state);
  const value = state.values[row.id] ?? 0;
  const editing = state.mode === "editing";
  const setValue = (index: number) => ({ ...state.values, [row.id]: within(index, row.options.length) });
  const turnList = (steps: number) => {
    const next = within(state.row + steps, rows.length);
    return stay({ ...state, mode: "list", row: next, turns: state.turns + 1, bumped: next !== state.row ? 0 : steps > 0 ? 1 : -1 });
  };
  /** A press or a tap on a row of the list. */
  const open = (index: number, target: Row): PageResult => {
    const at = state.values[target.id] ?? 0;
    const there: PageState = { ...state, row: index, mode: "list" };
    if (isSwitch(target)) return stay({ ...there, values: { ...state.values, [target.id]: at === 0 ? 1 : 0 } });
    // With nothing to reset there is nothing to ask.
    if (target.opens === "confirm" && !hasWork(target, state.values)) return stay(there);
    return stay({ ...there, mode: "editing", pointer: at, was: at, askedAt: now });
  };

  switch (event.type) {
    case "turn": {
      const steps = Number.isFinite(event.steps) ? Math.trunc(event.steps) : 0;
      if (steps === 0) return stay(state);
      // Turning away from a question is a no.
      if (!editing || row.opens === "confirm") return turnList(steps);
      if (row.opens === "inline") return stay({ ...state, values: setValue(moved(value, steps, row)) });
      return stay({ ...state, pointer: moved(state.pointer, steps, row) });
    }
    case "press":
    case "hold":
      if (!editing) return open(state.row, row);
      if (row.opens === "page") return stay({ ...state, mode: "list", values: setValue(state.pointer) });
      if (row.opens === "confirm") {
        // The second half of a double press is not an answer.
        if (now - state.askedAt < CONFIRM_AFTER_MS) return stay(state);
        return stay({ ...state, mode: "list", values: restored(state.values, row) });
      }
      return stay({ ...state, mode: "list" });
    case "back":
      if (!editing) return { state, close: true };
      // A row's own page changed nothing yet, and a question is a no. In place, the dial's try goes.
      return stay({ ...state, mode: "list", values: row.opens !== "inline" || value === state.was ? state.values : setValue(state.was) });
    case "leave":
      return editing ? stay({ ...state, mode: "list" }) : { state, close: true };
    case "step": {
      if (!editing || row.opens !== "inline" || !Number.isFinite(event.steps)) return stay(state);
      const next = moved(value, Math.trunc(event.steps), row);
      return stay({ ...state, was: next, values: next === value ? state.values : setValue(next) });
    }
    case "tapRow": {
      const tapped = rows[event.row];
      if (!tapped) return stay(state);
      // On a row's own page the list is not on screen, so there is no row to tap.
      if (editing && row.opens === "page") return stay(state);
      // A second tap on the row being edited in place closes it. On a row that asks first it is a
      // no, so a double tap never resets anything.
      if (editing && event.row === state.row) return stay({ ...state, mode: "list" });
      // Moving straight on to another row keeps what the first was changed to.
      return open(event.row, tapped);
    }
    case "tapOption":
      if (!editing || event.option < 0 || event.option >= row.options.length) return stay(state);
      return stay({ ...state, mode: "list", values: setValue(event.option) });
  }
}
