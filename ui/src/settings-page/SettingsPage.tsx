import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "../components/Icon";
import { LOOKS, type LookId } from "../looks/ids";
import { Mascot } from "../mascots/Mascot";
import { MASCOTS } from "../mascots/registry";
import type { Mode } from "../settings";
import { GROUP_SIZE, groupCount, groupOf, groupTurn, scrollFor, type PageEvent, type PageState, type Row } from "./model";
import { buddiesOn, mascotOf, modeOf } from "./rows";

/**
 * The Settings page, drawn over whatever screen is showing: the heading top left, the rows down
 * the left side, and the look's card on the right. A row that opens its own page replaces all
 * three with a grid of large cards, and the Buddy page keeps a large preview beside its grid.
 *
 * It only draws the state it is given and reports touches; `model.ts` decides what they mean.
 */

/** What the dial and Back do right now, as one line of help. */
const HELP = {
  list: "Turn · press to open · Back to close",
  inline: "Turn · press to keep · Back to undo",
  confirm: "Press to reset · Back to cancel",
  page: "Turn to point · press to choose · Back to leave it as it was",
} as const;

/** A row of the list and the gap under it, the window onto the list, and the room at its end. */
const ROW_H = 60;
const ROW_GAP = 4;
const LIST_H = 414;
const LIST_END = 12;

/**
 * The page fades in while its parts rise, and fades out. Only on a page that may move: not one
 * held still for a screenshot, and `app.css` stops both for someone who asked for less motion.
 */
const ENTER = "[[data-stage]:not([data-frozen])_&]:animate-[st-fade_0.16s_ease-out_backwards]";
const RISE = "[[data-stage]:not([data-frozen])_&]:animate-[st-rise_0.18s_cubic-bezier(0.16,1,0.3,1)_backwards]";
const LEAVE = "pointer-events-none opacity-0 [[data-stage]:not([data-frozen])_&]:transition-opacity [[data-stage]:not([data-frozen])_&]:duration-150";

/** The chosen option of a row, or the first when the settings name nothing. */
function chosen(row: Row, values: PageState["values"]): number {
  const index = values[row.id] ?? 0;
  if (!Number.isFinite(index) || row.options.length === 0) return 0;
  return Math.max(0, Math.min(row.options.length - 1, Math.trunc(index)));
}

/**
 * A look in small: a tiny Now playing in its own colours, shapes and type. `data-look` and
 * `data-mode` make that look's tokens apply inside this element and nowhere else.
 *
 * The background is laid out at the size of the real screen and scaled down, so a picture made
 * for the screen fits. A look whose background is a component sets `--st-preview-bg` to a CSS
 * `background` that stands in for it. The wrapper clears that token, or a look without one would
 * inherit it from the look that is on.
 */
function LookSwatch({ look, mode }: { look: LookId; mode: Mode }) {
  return (
    <span aria-hidden="true" className="block w-full" style={{ "--st-preview-bg": "initial" } as CSSProperties}>
      <span
        data-look={look}
        data-mode={mode}
        data-screen="now"
        className="relative block h-24 w-full overflow-hidden rounded-[10px] border border-line bg-bk font-look text-fg"
      >
        <span
          className="absolute left-0 top-0 h-[480px] w-[800px] origin-top-left scale-[0.2]"
          style={{ background: "var(--st-preview-bg, var(--st-wash, none))" }}
        />
        <span className="absolute inset-x-2.5 top-2 flex gap-1.5">
          <i className="h-1 flex-1 rounded-full bg-acc" />
          <i className="h-1 flex-1 rounded-full bg-fg/30" />
          <i className="h-1 flex-1 rounded-full bg-fg/30" />
          <i className="h-1 flex-1 rounded-full bg-fg/30" />
        </span>
        <span className="absolute inset-x-2.5 bottom-2.5 top-5 flex items-center justify-between">
          <span className="text-[30px] font-extrabold leading-none tracking-[-1px]">2:32</span>
          <span className="grid h-10 w-10 place-items-center rounded-full bg-acc text-[18px] text-ink">
            <Icon name="play" />
          </span>
        </span>
        <span className="absolute inset-x-2.5 bottom-2 h-1 rounded-full bg-fg/30">
          <i className="block h-full w-2/5 rounded-full bg-acc" />
        </span>
      </span>
    </span>
  );
}

/** The two buttons that do by touch what a turn of the dial does, round the value they change. */
function Stepper({ row, at, value, onTurn }: { row: Row; at: number; value: string; onTurn: (way: 1 | -1) => void }) {
  // A row that stops at its ends counts up and down; the others go round.
  const button = "grid h-full w-13 shrink-0 place-items-center text-[24px] font-semibold active:bg-chip disabled:opacity-30";
  return (
    <>
      <button type="button" aria-label={`Previous ${row.label}`} disabled={row.clamps && at === 0} onClick={() => onTurn(-1)} className={button}>
        {row.clamps ? "−" : "‹"}
      </button>
      <span className="min-w-12 shrink-0 whitespace-nowrap text-center text-[16px] font-semibold">{value}</span>
      <button type="button" aria-label={`Next ${row.label}`} disabled={row.clamps && at === row.options.length - 1} onClick={() => onTurn(1)} className={button}>
        {row.clamps ? "+" : "›"}
      </button>
    </>
  );
}

function List({ rows, state, onEvent }: { rows: readonly Row[]; state: PageState; onEvent: (event: PageEvent) => void }) {
  const list = useRef<HTMLUListElement>(null);
  // The selected row stays in view with a neighbour on each side.
  useLayoutEffect(() => {
    const box = list.current;
    if (box) box.scrollTop = scrollFor(state.row, rows.length, box.scrollTop, LIST_H, ROW_H + ROW_GAP, LIST_END);
  }, [state.row, rows.length]);
  // A wheel is the dial here (input.ts hears it on the window), so it must not scroll the list too.
  useEffect(() => {
    const box = list.current;
    const stop = (event: WheelEvent) => event.preventDefault();
    box?.addEventListener("wheel", stop, { passive: false });
    return () => box?.removeEventListener("wheel", stop);
  }, []);

  return (
    <ul
      ref={list}
      className="absolute left-4 top-[66px] flex w-[404px] flex-col overflow-y-auto overscroll-contain [scrollbar-width:none]"
      style={{ height: LIST_H, gap: ROW_GAP, paddingBottom: LIST_END }}
    >
      {rows.map((item, index) => {
        const current = index === state.row;
        const editing = current && state.mode === "editing";
        const at = chosen(item, state.values);
        const value = item.says?.(at, state.values) ?? item.options[at] ?? "";
        const tap = () => onEvent({ type: "tapRow", row: index });
        return (
          <li key={item.id} className="shrink-0" style={{ height: ROW_H }}>
            {editing ? (
              // A row being edited: a tap on its label closes it again.
              <div aria-current="true" className="flex h-full w-full items-center overflow-hidden rounded-look pl-4 pr-1 ring-[3px] ring-acc ring-inset">
                <button type="button" onClick={tap} className="h-full min-w-0 flex-1 truncate text-left text-[18px] font-bold">
                  {item.opens === "confirm" ? "Reset them all?" : item.label}
                </button>
                {item.opens === "confirm" ? (
                  // Cancel is where a second tap on the row's end lands.
                  <>
                    <button type="button" onClick={() => onEvent({ type: "press" })} className="mr-1 h-12 shrink-0 rounded-look bg-acc px-4 text-[16px] font-bold text-ink">
                      Reset
                    </button>
                    <button type="button" onClick={() => onEvent({ type: "back" })} className="h-12 shrink-0 rounded-look px-3 text-[16px] font-semibold active:bg-chip">
                      Cancel
                    </button>
                  </>
                ) : (
                  <Stepper row={item} at={at} value={value} onTurn={(way) => onEvent({ type: "turn", steps: way })} />
                )}
              </div>
            ) : (
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                onClick={tap}
                className={`flex h-full w-full items-center justify-between rounded-look px-4 ${current ? "bg-acc text-ink" : "active:bg-chip"}`}
              >
                <span className="min-w-0 truncate text-[18px] font-bold">{item.label}</span>
                <span className="ml-3 shrink-0 whitespace-nowrap text-[16px] font-semibold">{value}</span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The character the dial points at, large and awake, and how to see it if Buddies is off. */
function BuddyPreview({ values, switchLabel }: { values: PageState["values"]; switchLabel: string }) {
  const kind = mascotOf(values);
  return (
    <div className="absolute right-4 top-[66px] flex h-[364px] w-[228px] flex-col items-center justify-center gap-1 rounded-look border border-line bg-surface px-4 text-center">
      <Mascot kind={kind} state="idle" size={170} />
      <div className="w-full truncate text-[28px] font-extrabold leading-[1.3]">{MASCOTS[kind].name}</div>
      <div className="text-[16px] font-semibold text-sub">{MASCOTS[kind].vname}</div>
      {buddiesOn(values) ? null : (
        <div className="mt-2 text-balance text-[14px] font-medium leading-[1.35] text-sub">
          Buddies are off. To see it on your screens, set <b className="text-fg">{switchLabel}</b> to On.
        </div>
      )}
    </div>
  );
}

function Choices({ row, rows, state, onEvent }: { row: Row; rows: readonly Row[]; state: PageState; onEvent: (event: PageEvent) => void }) {
  const inUse = chosen(row, state.values);
  const groups = groupCount(row.options.length);
  const group = groupOf(state.pointer, row.options.length);
  const shown = row.options.slice(group * GROUP_SIZE, (group + 1) * GROUP_SIZE);
  const withBuddies = row.id === "buddy";
  const withLooks = row.id === "look";
  const turnGroup = (way: 1 | -1) => onEvent({ type: "turn", steps: groupTurn(state.pointer, row.options.length, way) });
  // The Buddy page leaves the right side to the preview.
  const width = withBuddies ? "w-[528px]" : "w-[768px]";

  return (
    <>
      <div className={`absolute left-4 top-[66px] grid grid-cols-4 gap-2.5 ${width}`}>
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
              className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-look border border-line bg-surface active:bg-chip ${
                withLooks ? "h-[176px] px-3" : "h-[150px] px-1.5"
              } ${pointed ? "ring-[3px] ring-acc ring-inset" : ""}`}
            >
              {withBuddies ? <Mascot kind={mascotOf({ ...state.values, buddy: index })} size={80} still /> : null}
              {withLooks && LOOKS[index] ? <LookSwatch look={LOOKS[index].id} mode={modeOf(state.values)} /> : null}
              <span className={`w-full truncate text-center font-bold leading-[24px] ${withBuddies ? "text-[15px]" : "text-[18px]"}`}>{option}</span>
              {/* The line is always there, so the pictures stay level across a row. */}
              <span className="h-5 text-[14px] font-semibold leading-5 text-sub">{index === inUse ? "Current" : ""}</span>
            </button>
          );
        })}
      </div>
      {groups > 1 ? (
        <div className={`absolute left-4 top-[382px] flex h-12 items-center justify-center gap-2 text-[16px] font-semibold ${width}`}>
          <button
            type="button"
            aria-label="Previous choices"
            onClick={() => turnGroup(-1)}
            className="grid h-12 w-16 place-items-center rounded-look border border-line bg-surface text-[20px] active:bg-chip"
          >
            ‹
          </button>
          <span className="w-20 text-center">{`${group + 1} of ${groups}`}</span>
          <button
            type="button"
            aria-label="More choices"
            onClick={() => turnGroup(1)}
            className="grid h-12 w-16 place-items-center rounded-look border border-line bg-surface text-[20px] active:bg-chip"
          >
            ›
          </button>
        </div>
      ) : null}
      {withBuddies ? (
        <BuddyPreview
          values={{ ...state.values, buddy: state.pointer }}
          switchLabel={rows.find((item) => item.id === "buddyShows")?.label ?? "Buddies"}
        />
      ) : null}
      <p className="absolute inset-x-0 bottom-3 text-center text-[15px] font-medium text-sub">{HELP.page}</p>
    </>
  );
}

/** The card beside the list: the buddy, the look, and what the dial does. */
function LookCard({ rows, state }: { rows: readonly Row[]; state: PageState }) {
  const lookRow = rows.find((item) => item.id === "look");
  const lookAt = lookRow ? chosen(lookRow, state.values) : 0;
  const lookName = lookRow?.options[lookAt] ?? "";
  const buddies = buddiesOn(state.values);
  const opens = rows[state.row]?.opens;
  const help = state.mode === "list" ? HELP.list : opens === "confirm" ? HELP.confirm : HELP.inline;
  return (
    <div className="absolute right-5 top-5 flex h-[440px] w-[332px] flex-col items-center justify-center gap-2.5 rounded-look border border-line bg-surface px-4 text-center">
      <div className={buddies ? undefined : "opacity-35"}>
        <Mascot kind={mascotOf(state.values)} size={150} still={!buddies} />
      </div>
      {buddies ? null : <div className="text-[14px] font-semibold text-sub">Buddies are off</div>}
      {lookName ? (
        <>
          <div className="text-[14px] font-bold uppercase tracking-[1.6px] text-sub">
            {`${lookRow?.label ?? "Look"} ${lookAt + 1} of ${lookRow?.options.length ?? 0}`}
          </div>
          <div className="w-full truncate text-[34px] font-extrabold leading-[1.3] tracking-[-1px]">{lookName}</div>
        </>
      ) : null}
      <div className="whitespace-nowrap text-[14px] font-medium text-sub">{help}</div>
    </div>
  );
}

/**
 * `state` is null while Settings is closed. Leaving the page mounted then lets it fade out: it
 * keeps drawing its last state, takes no touches, and is gone when the fade ends.
 */
export function SettingsPage({
  rows,
  state,
  onEvent,
}: {
  rows: readonly Row[];
  state: PageState | null;
  onEvent: (event: PageEvent) => void;
}) {
  const [last, setLast] = useState(state);
  if (state && state !== last) setLast(state);
  const drawn = state ?? last;
  const leaving = !state && drawn !== null;
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!leaving) return;
    let stale = false;
    const gone = () => {
      if (!stale) setLast(null);
    };
    // The fade itself says when it is over. Where nothing may move there is none, and it goes at once.
    const fades = root.current?.getAnimations?.() ?? [];
    if (fades.length === 0) gone();
    else void Promise.all(fades.map((fade) => fade.finished)).then(gone, gone);
    return () => {
      stale = true;
    };
  }, [leaving]);
  if (!drawn) return null;

  const row = rows[drawn.row];
  const onOwnPage = drawn.mode === "editing" && row?.opens === "page";
  return (
    <div
      ref={root}
      role="dialog"
      data-settings
      aria-label="Settings"
      aria-hidden={leaving || undefined}
      className={`absolute inset-0 z-10 overflow-hidden bg-bk text-fg ${leaving ? LEAVE : ENTER}`}
    >
      <div className={`absolute inset-0 ${leaving ? "" : RISE}`}>
        <div className="absolute left-4 top-2 flex h-[50px] w-[404px] items-center gap-3">
          <button
            type="button"
            onClick={() => onEvent({ type: "back" })}
            className="flex h-full shrink-0 items-center gap-2 rounded-look border border-line bg-surface px-4 text-[18px] font-bold active:bg-chip"
          >
            <span aria-hidden="true">‹</span>
            Back
          </button>
          <h1 className="min-w-0 flex-1 truncate text-[26px] font-extrabold tracking-[-0.4px]">
            {onOwnPage && row ? `Settings › ${row.label}` : "Settings"}
          </h1>
        </div>
        {onOwnPage && row ? (
          <Choices row={row} rows={rows} state={drawn} onEvent={onEvent} />
        ) : (
          <>
            <List rows={rows} state={drawn} onEvent={onEvent} />
            <LookCard rows={rows} state={drawn} />
          </>
        )}
      </div>
    </div>
  );
}
