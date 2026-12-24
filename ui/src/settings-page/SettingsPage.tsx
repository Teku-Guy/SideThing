import { Fragment } from "react";
import { LOOKS, type LookId } from "../looks/ids";
import { Mascot } from "../mascots/Mascot";
import type { Mode } from "../settings";
import { GROUP_SIZE, groupCount, groupOf, groupTurn, type PageEvent, type PageState, type Row } from "./model";
import { buddiesOn, mascotOf, modeOf } from "./rows";

/**
 * The Settings page, drawn over whatever screen is showing, as the prototype lays it out:
 * the heading top left, the rows down the left side, and the look's card on the right. A row
 * that opens its own page replaces all three with a grid of large cards.
 *
 * It only draws the state it is given and reports touches; `model.ts` decides what they mean.
 */

/** What the dial and Back do right now, as the line of help. */
const HELP = {
  list: "Turn to move · press to open · Back to close",
  editing: "Turn to change · press to keep · Back to undo",
  page: "Turn to point · press to choose · Back to leave it as it was",
} as const;

/** The chosen option of a row, or the first when the settings name nothing. */
function chosen(row: Row, values: PageState["values"]): number {
  const index = values[row.id] ?? 0;
  if (!Number.isFinite(index) || row.options.length === 0) return 0;
  return Math.max(0, Math.min(row.options.length - 1, Math.trunc(index)));
}

/**
 * A look in small, in its own colours and type: `data-look` and `data-mode` here make that
 * look's tokens apply inside this element and nowhere else.
 */
function LookSwatch({ look, mode }: { look: LookId; mode: Mode }) {
  return (
    <span
      aria-hidden="true"
      data-look={look}
      data-mode={mode}
      data-screen="now"
      className="flex h-[72px] w-full items-center justify-center gap-2 rounded-[10px] border border-line bg-bk font-look text-fg"
      style={{ backgroundImage: "var(--st-wash)" }}
    >
      <span className="text-[24px] font-extrabold leading-tight">Aa</span>
      <span className="h-9 w-9 rounded-look border border-line bg-surface" />
      <span className="grid h-9 w-9 place-items-center rounded-full bg-acc text-[14px] text-ink">▶</span>
    </span>
  );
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
  const groups = groupCount(choices.length);
  const group = groupOf(state.pointer, choices.length);
  const shown = choices.slice(group * GROUP_SIZE, (group + 1) * GROUP_SIZE);
  // Only the Buddy row's own page draws a character above each name.
  const withBuddies = onOwnPage && row?.id === "buddy";
  const withLooks = onOwnPage && row?.id === "look";
  const buddies = buddiesOn(state.values);
  const turnGroup = (way: 1 | -1) =>
    onEvent({ type: "turn", steps: groupTurn(state.pointer, choices.length, way) });

  return (
    <div
      role="dialog"
      aria-label="Settings"
      className="absolute inset-0 z-10 overflow-hidden bg-bk text-fg"
    >
      <div className="absolute left-4 top-2 flex h-[50px] w-[404px] items-center gap-3">
        <button
          type="button"
          onClick={() => onEvent({ type: "back" })}
          className="flex h-full shrink-0 items-center gap-2 rounded-look border border-line bg-surface px-4 text-[18px] font-bold"
        >
          <span aria-hidden="true">‹</span>
          Back
        </button>
        <h1 className="min-w-0 flex-1 truncate text-[26px] font-extrabold tracking-[-0.4px]">
          {onOwnPage && row ? `Settings › ${row.label}` : "Settings"}
        </h1>
      </div>

      {onOwnPage && row ? (
        <>
          <div className="absolute left-4 right-4 top-[66px] grid grid-cols-4 gap-2.5">
            {shown.map((option, place) => {
              // The choice's real index, which is not its place among the eight on screen.
              const index = group * GROUP_SIZE + place;
              const pointed = index === state.pointer;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={pointed}
                  onClick={() => onEvent({ type: "tapOption", option: index })}
                  className={`flex h-[150px] min-w-0 flex-col items-center justify-center gap-1 rounded-look border border-line bg-surface px-3 ${
                    pointed ? "ring-[3px] ring-acc ring-inset" : ""
                  }`}
                >
                  {withBuddies ? (
                    <Mascot kind={mascotOf({ ...state.values, buddy: index })} size={80} still />
                  ) : null}
                  {withLooks && LOOKS[index] ? (
                    <LookSwatch look={LOOKS[index].id} mode={modeOf(state.values)} />
                  ) : null}
                  <span className="w-full truncate text-center text-[18px] font-bold leading-[24px]">{option}</span>
                  {/* The line is always there, so the pictures stay level across a row. */}
                  <span className="h-5 text-[14px] font-semibold leading-5 text-sub">
                    {index === inUse ? "Current" : ""}
                  </span>
                </button>
              );
            })}
          </div>
          {groups > 1 ? (
            <div className="absolute inset-x-0 top-[382px] flex h-12 items-center justify-center gap-2 text-[16px] font-semibold">
              <button
                type="button"
                aria-label="Previous choices"
                onClick={() => turnGroup(-1)}
                className="grid h-12 w-16 place-items-center rounded-look border border-line bg-surface text-[20px]"
              >
                ‹
              </button>
              <span className="w-20 text-center">{`${group + 1} of ${groups}`}</span>
              <button
                type="button"
                aria-label="More choices"
                onClick={() => turnGroup(1)}
                className="grid h-12 w-16 place-items-center rounded-look border border-line bg-surface text-[20px]"
              >
                ›
              </button>
            </div>
          ) : null}
          <p className="absolute inset-x-0 bottom-3 text-center text-[15px] font-medium text-sub">{HELP.page}</p>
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

          <div className="absolute right-5 top-5 flex h-[440px] w-[332px] flex-col items-center justify-center gap-2.5 rounded-look border border-line bg-surface px-6 text-center">
            <div className={buddies ? undefined : "opacity-35"}>
              <Mascot kind={mascotOf(state.values)} size={150} still={!buddies} />
            </div>
            {buddies ? null : <div className="text-[14px] font-semibold text-sub">Buddies are off</div>}
            {lookName ? (
              <>
                <div className="text-[14px] font-bold uppercase tracking-[1.6px] text-sub">
                  {`${lookRow?.label ?? "Look"} ${lookAt + 1} of ${lookRow?.options.length ?? 0}`}
                </div>
                <div className="w-full truncate text-[34px] font-extrabold leading-[1.3] tracking-[-1px]">
                  {lookName}
                </div>
              </>
            ) : null}
            <div className="text-balance text-[15px] font-medium text-sub">
              {/* The line may break between two hints, never inside one. */}
              {HELP[state.mode].split(" · ").map((hint, place, all) => (
                <Fragment key={hint}>
                  <span className="whitespace-nowrap">{place < all.length - 1 ? `${hint} ·` : hint}</span>{" "}
                </Fragment>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
