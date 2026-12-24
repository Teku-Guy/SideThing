/**
 * How the Settings page behaves, with nothing about how it looks. The page is a list of rows.
 * A short row (Mode, Brightness) changes in place: press it, turn the dial, and the change
 * applies at once. A long row (Look) opens its own page of choices: turn to point, press to
 * choose, and nothing changes until the press.
 */
export interface Row {
  id: string;
  label: string;
  /** The choices, in order, as the page writes them. */
  options: readonly string[];
  /** "inline" changes in place and applies at once. "page" opens its own page of choices. */
  opens: "inline" | "page";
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
  /** The chosen option of every row, by the row's id. */
  values: Readonly<Record<string, number>>;
}

export type PageEvent =
  | { type: "turn"; steps: number }
  | { type: "press" }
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
  return { row: 0, mode: "list", pointer: 0, values: safe };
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
      if (row.opens === "inline") return stay({ ...state, values: setValue(moved(value, steps, row)) });
      return stay({ ...state, pointer: moved(state.pointer, steps, row) });
    }
    case "press":
      if (state.mode === "list") return stay({ ...state, mode: "editing", pointer: value });
      if (row.opens === "page") return stay({ ...state, mode: "list", values: setValue(state.pointer) });
      return stay({ ...state, mode: "list" });
    case "back":
      // Leaving a row's own page keeps the old value: only a press chooses.
      if (state.mode === "editing") return stay({ ...state, mode: "list" });
      return { state, close: true };
    case "tapRow": {
      const tapped = rows[event.row];
      if (!tapped) return stay(state);
      // On a row's own page the list is not on screen, so there is no row to tap.
      if (state.mode === "editing" && row.opens === "page") return stay(state);
      // A second tap on the row being edited in place closes it: touch needs a way out too.
      if (state.mode === "editing" && event.row === state.row) return stay({ ...state, mode: "list" });
      return stay({ ...state, row: event.row, mode: "editing", pointer: state.values[tapped.id] ?? 0 });
    }
    case "tapOption":
      if (state.mode !== "editing" || event.option < 0 || event.option >= row.options.length) return stay(state);
      return stay({ ...state, mode: "list", values: setValue(event.option) });
  }
}
