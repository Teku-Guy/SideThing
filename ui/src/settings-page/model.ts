/**
 * How the Settings page behaves, with nothing about how it looks. The page is a list of rows.
 * A short row (Mode, Brightness) changes in place: press it, turn the dial, and the change
 * applies at once. A long row (Look) opens its own page of choices: turn to point, press to
 * choose, and nothing changes until the press. In both, a press keeps the choice and back
 * leaves the row as it was before it was opened. A row that asks first (Reset settings) does
 * nothing on the first press: the second press does it, and back or a turn takes the question away.
 */
export interface Row {
  id: string;
  label: string;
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
  /** The value the open row had when it was opened: what back returns to. */
  was: number;
  /** The chosen option of every row, by the row's id. */
  values: Readonly<Record<string, number>>;
}

export type PageEvent =
  | { type: "turn"; steps: number }
  | { type: "press" }
  /** The dial held down. It means the same as a press here, so a slow press is never lost. */
  | { type: "hold" }
  | { type: "back" }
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
  return { row: 0, mode: "list", pointer: 0, was: 0, values: safe };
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
 * How far down the list is scrolled so that a row is fully in view with one more row on either
 * side of it, where there is one. It moves only when it has to. `pitch` is a row and the gap
 * under it, `view` the height of the window onto the list, `pad` the room under the last row.
 */
export function scrollFor(row: number, count: number, scrolled: number, view: number, pitch: number, pad = 0): number {
  const top = Math.max(0, row - 1) * pitch;
  const bottom = row + 2 >= count ? count * pitch + pad : (row + 2) * pitch;
  if (top < scrolled) return top;
  return bottom > scrolled + view ? bottom - view : scrolled;
}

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

export function stepPage(rows: readonly Row[], state: PageState, event: PageEvent): PageResult {
  const stay = (next: PageState): PageResult => ({ state: next, close: false });
  const row = rows[state.row];
  if (!row) return stay(state);
  const value = state.values[row.id] ?? 0;
  const setValue = (index: number) => ({ ...state.values, [row.id]: within(index, row.options.length) });

  switch (event.type) {
    case "turn": {
      const steps = Number.isFinite(event.steps) ? Math.trunc(event.steps) : 0;
      if (steps === 0) return stay(state);
      if (state.mode === "list") return stay({ ...state, row: within(state.row + steps, rows.length) });
      // Turning away from a question is a no.
      if (row.opens === "confirm") return stay({ ...state, mode: "list", row: within(state.row + steps, rows.length) });
      if (row.opens === "inline") return stay({ ...state, values: setValue(moved(value, steps, row)) });
      return stay({ ...state, pointer: moved(state.pointer, steps, row) });
    }
    case "press":
    case "hold":
      if (state.mode === "list") return stay({ ...state, mode: "editing", pointer: value, was: value });
      if (row.opens === "page") return stay({ ...state, mode: "list", values: setValue(state.pointer) });
      if (row.opens === "confirm") return stay({ ...state, mode: "list", values: restored(state.values, row) });
      return stay({ ...state, mode: "list" });
    case "back":
      if (state.mode === "list") return { state, close: true };
      // Only a press keeps a choice. A row's own page changed nothing yet; a row edited in
      // place gets its old value back.
      return stay({ ...state, mode: "list", values: value === state.was ? state.values : setValue(state.was) });
    case "tapRow": {
      const tapped = rows[event.row];
      if (!tapped) return stay(state);
      // On a row's own page the list is not on screen, so there is no row to tap.
      if (state.mode === "editing" && row.opens === "page") return stay(state);
      // A second tap on the row being edited in place closes it: touch needs a way out too. On a
      // row that asks first it is a no, so a double tap never resets anything.
      if (state.mode === "editing" && event.row === state.row) return stay({ ...state, mode: "list" });
      // Moving straight on to another row keeps what the first was changed to.
      const current = state.values[tapped.id] ?? 0;
      return stay({ ...state, row: event.row, mode: "editing", pointer: current, was: current });
    }
    case "tapOption":
      if (state.mode !== "editing" || event.option < 0 || event.option >= row.options.length) return stay(state);
      return stay({ ...state, mode: "list", values: setValue(event.option) });
  }
}
