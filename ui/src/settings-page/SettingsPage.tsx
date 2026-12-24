import { Mascot } from "../mascots/Mascot";
import type { PageEvent, PageState, Row } from "./model";
import { mascotOf } from "./rows";

/**
 * The Settings page, drawn over whatever screen is showing, as the prototype lays it out:
 * the heading top left, the rows down the left side, and the look's card on the right. A row
 * that opens its own page replaces all three with a grid of large cards.
 *
 * It only draws the state it is given and reports touches; `model.ts` decides what they mean.
 */

/** What the dial does right now, as the line of help under the look's name. */
const HELP = {
  list: "Turn to move. Press to open. Back to close.",
  editing: "Turn to change. Press to keep.",
} as const;

/** On a row's own page, back leaves the old value in place. */
const PAGE_HELP = "Turn to point. Press to choose. Back to leave it as it was.";

/**
 * Four cards across, and only two rows of them fit above the help line. A row with more
 * choices than that shows only the group of eight the pointer is in.
 */
const MAX_CARDS = 8;

/** Which group of eight a row's own page shows: the one holding the pointer. */
function groupOf(pointer: number, count: number): number {
  if (!Number.isFinite(pointer) || count <= 0) return 0;
  return Math.max(0, Math.min(Math.ceil(count / MAX_CARDS) - 1, Math.floor(pointer / MAX_CARDS)));
}

/** The chosen option of a row, or the first when the settings name nothing. */
function chosen(row: Row, values: PageState["values"]): number {
  const index = values[row.id] ?? 0;
  if (!Number.isFinite(index) || row.options.length === 0) return 0;
  return Math.max(0, Math.min(row.options.length - 1, Math.trunc(index)));
}

export function SettingsPage({
  rows,
  state,
  onEvent,
}: {
  rows: readonly Row[];
  state: PageState;
  onEvent: (event: PageEvent) => void;
}) {
  const row = rows[state.row];
  const onOwnPage = state.mode === "editing" && row?.opens === "page";
  const lookRow = rows.find((item) => item.id === "look");
  const lookAt = lookRow ? chosen(lookRow, state.values) : 0;
  const lookName = lookRow?.options[lookAt] ?? "";
  const inUse = row ? chosen(row, state.values) : 0;
  const choices = onOwnPage && row ? row.options : [];
  const groups = Math.ceil(choices.length / MAX_CARDS);
  const group = groupOf(state.pointer, choices.length);
  const shown = choices.slice(group * MAX_CARDS, group * MAX_CARDS + MAX_CARDS);
  // Only the Buddy row's own page draws a character above each name.
  const withBuddies = onOwnPage && row?.id === "buddy";

  return (
    <div
      role="dialog"
      aria-label="Settings"
      className="absolute inset-0 z-10 overflow-hidden bg-bk text-fg"
    >
      <h1 className="absolute left-6 right-6 top-[18px] truncate text-[26px] font-extrabold tracking-[-0.4px]">
        {onOwnPage && row ? `Settings › ${row.label}` : "Settings"}
      </h1>

      {onOwnPage && row ? (
        <>
          <div className="absolute left-4 right-4 top-[66px] grid grid-cols-4 gap-2.5">
            {shown.map((option, place) => {
              // The choice's real index, which is not its place among the eight on screen.
              const index = group * MAX_CARDS + place;
              const pointed = index === state.pointer;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={pointed}
                  onClick={() => onEvent({ type: "tapOption", option: index })}
                  className={`flex h-[112px] min-w-0 flex-col items-center justify-center ${
                    withBuddies ? "gap-0.5" : "gap-1"
                  } rounded-look border border-line bg-surface ${
                    pointed ? "ring-[3px] ring-acc ring-inset" : ""
                  }`}
                >
                  {withBuddies ? (
                    <Mascot kind={mascotOf({ ...state.values, buddy: index })} size={64} still />
                  ) : null}
                  <span
                    className={`w-full truncate px-3 text-center text-[18px] font-bold ${
                      withBuddies ? "pb-1 leading-none" : ""
                    }`}
                  >
                    {option}
                  </span>
                  {index === inUse ? (
                    <span className="text-[14px] font-semibold text-sub">Current</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <p className="absolute inset-x-0 bottom-6 text-center text-[15px] font-medium text-sub">
            {groups > 1 ? `${group + 1} of ${groups} · ${PAGE_HELP}` : PAGE_HELP}
          </p>
        </>
      ) : (
        <>
          <ul className="absolute left-4 top-[66px] flex w-[404px] flex-col gap-1">
            {rows.map((item, index) => {
              const current = index === state.row;
              const editing = current && state.mode === "editing";
              const at = chosen(item, state.values);
              const value = item.says?.(at, state.values) ?? item.options[at] ?? "";
              return (
                <li key={item.id}>
                  {editing ? (
                    // A row edited in place: the label closes it again, and the two arrows do by
                    // touch what a turn of the dial does.
                    <div
                      aria-current="true"
                      className="flex h-[54px] w-full items-center rounded-look pl-4 ring-[3px] ring-acc ring-inset"
                    >
                      <button
                        type="button"
                        onClick={() => onEvent({ type: "tapRow", row: index })}
                        className="h-full min-w-0 flex-1 truncate text-left text-[18px] font-bold"
                      >
                        {item.label}
                      </button>
                      <button
                        type="button"
                        aria-label={`Previous ${item.label}`}
                        onClick={() => onEvent({ type: "turn", steps: -1 })}
                        className="grid h-full w-12 shrink-0 place-items-center text-[20px] font-semibold"
                      >
                        ‹
                      </button>
                      <span className="shrink-0 whitespace-nowrap text-[16px] font-semibold">{value}</span>
                      <button
                        type="button"
                        aria-label={`Next ${item.label}`}
                        onClick={() => onEvent({ type: "turn", steps: 1 })}
                        className="grid h-full w-12 shrink-0 place-items-center text-[20px] font-semibold"
                      >
                        ›
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-current={current ? "true" : undefined}
                      onClick={() => onEvent({ type: "tapRow", row: index })}
                      className={`flex h-[54px] w-full items-center justify-between rounded-look px-4 ${
                        current ? "bg-acc text-ink" : ""
                      }`}
                    >
                      <span className="min-w-0 truncate text-[18px] font-bold">{item.label}</span>
                      <span className="ml-3 shrink-0 whitespace-nowrap text-[16px] font-semibold">{value}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="absolute right-5 top-5 flex h-[440px] w-[332px] flex-col items-center justify-center gap-2.5 rounded-look border border-line bg-surface text-center shadow-[0_24px_60px_black] shadow-shade/55">
            <Mascot kind={mascotOf(state.values)} size={150} />
            {lookName ? (
              <>
                <div className="px-6 text-[14px] font-bold uppercase tracking-[1.6px] text-acc">
                  {`${lookRow?.label ?? "Look"} ${lookAt + 1} of ${lookRow?.options.length ?? 0}`}
                </div>
                <div className="w-full truncate text-[34px] font-extrabold leading-none tracking-[-1px]">
                  {lookName}
                </div>
              </>
            ) : null}
            <div className="text-[15px] font-medium text-sub">
              {HELP[state.mode === "editing" ? "editing" : "list"]}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
