import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LOOKS } from "../looks/ids";
import { Mascot } from "../mascots/Mascot";
import { MASCOTS } from "../mascots/registry";
import { LookPreview } from "./LookPreview";
import { GROUP_SIZE, groupCount, groupOf, groupTurn, scrollFor, type PageEvent, type PageState, type Row } from "./model";
import { buddiesOn, helpLine, mascotOf, modeOf, needsBuddies } from "./rows";

/**
 * The Settings page, drawn over whatever screen is showing: the heading top left, the rows down
 * the left side, and a card on the right that explains the row the dial is on. A row that opens its own page replaces all
 * three with a grid of large cards, and the Buddy page keeps a large preview beside its grid.
 *
 * It only draws the state it is given and reports touches; `model.ts` decides what they mean.
 */

/** A row of the list with the gap under it, how many fit whole, and the strip where the next one peeks. */
const ROW_H = 58;
const ROW_GAP = 4;
const PITCH = ROW_H + ROW_GAP;
const WHOLE_ROWS = 6;
const PEEK_H = 42;
const LIST_H = WHOLE_ROWS * PITCH + PEEK_H;

/** How far the list gives when the dial runs into one of its ends, and for how long. */
const BUMP_PX = 7;
const BUMP_MS = 190;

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

/** The two buttons that do by touch what a turn of the dial does, round the value they change. */
function Stepper({ row, at, value, onTurn }: { row: Row; at: number; value: string; onTurn: (way: 1 | -1) => void }) {
  // A row that stops at its ends counts up and down; the others go round.
  const button = "grid h-full w-12 shrink-0 place-items-center text-[24px] font-semibold active:bg-chip disabled:opacity-30";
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

/** The list gives a little and comes back: there is nothing further that way. */
function bump(box: HTMLElement, way: 1 | -1): Animation | undefined {
  const still = box.closest("[data-frozen]") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (still || !box.animate) return undefined;
  return box.animate([{ transform: "none" }, { transform: `translateY(${way * BUMP_PX}px)`, offset: 0.35 }, { transform: "none" }], { duration: BUMP_MS, easing: "ease-out" });
}

function List({ rows, state, onEvent }: { rows: readonly Row[]; state: PageState; onEvent: (event: PageEvent) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const bumping = useRef<Animation>(undefined);
  const height = rows.length * PITCH;
  const [more, setMore] = useState(height > LIST_H);
  const look = (box: HTMLElement) => setMore(box.scrollTop + LIST_H < height);
  // The selected row stays in view with a neighbour on each side. Every turn sees to it, also one
  // that ran into an end, because a finger may have scrolled the row away.
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    box.scrollTop = scrollFor(state.row, rows.length, box.scrollTop, WHOLE_ROWS, PITCH);
    look(box);
  }, [state.row, state.turns, rows.length]);
  const seenTurns = useRef(state.turns);
  useEffect(() => {
    const turned = seenTurns.current !== state.turns;
    seenTurns.current = state.turns;
    if (!turned || !state.bumped || !list.current) return;
    bumping.current?.cancel();
    bumping.current = bump(list.current, state.bumped);
  }, [state.turns, state.bumped]);
  // A wheel is the dial here (input.ts hears it on the window), so it must not scroll the list too.
  useEffect(() => {
    const box = list.current;
    const stop = (event: WheelEvent) => event.preventDefault();
    box?.addEventListener("wheel", stop, { passive: false });
    return () => box?.removeEventListener("wheel", stop);
  }, []);

  return (
    <>
      {/* It always comes to rest with a row at the top, so that it also ends on a whole one. */}
      <ul
        ref={list}
        onScroll={(event) => look(event.currentTarget)}
        className="absolute left-4 top-[66px] flex w-[404px] snap-y snap-mandatory flex-col overflow-y-auto overscroll-contain [scrollbar-width:none]"
        style={{ height: LIST_H, gap: ROW_GAP, paddingBottom: PEEK_H + ROW_GAP }}
      >
        {rows.map((item, index) => {
          const current = index === state.row;
          const editing = current && state.mode === "editing";
          const at = chosen(item, state.values);
          const value = item.says?.(at, state.values) ?? item.options[at] ?? "";
          // Paler and thinner, but no paler than can be read on the brightest background.
          const faded = needsBuddies(item) && !buddiesOn(state.values);
          const tap = () => onEvent({ type: "tapRow", row: index });
          return (
            <li key={item.id} className="shrink-0 snap-start" style={{ height: ROW_H }}>
              {editing ? (
                // A row being edited: a tap on its label closes it again, as Done does.
                <div aria-current="true" className="flex h-full w-full items-center overflow-hidden rounded-look pl-4 pr-1.5 ring-[3px] ring-acc ring-inset">
                  <button type="button" onClick={tap} className="h-full min-w-0 flex-1 text-left text-[18px] font-bold leading-[1.15]">
                    <span className="line-clamp-2">{item.opens === "confirm" ? "Reset them all?" : item.label}</span>
                  </button>
                  {item.opens === "confirm" ? (
                    // Cancel is where a second tap on the row's end lands.
                    <>
                      <button type="button" onClick={() => onEvent({ type: "press" })} className="mr-1 h-12 shrink-0 rounded-look bg-acc px-4 text-[16px] font-bold text-ink">
                        Reset
                      </button>
                      <button type="button" onClick={() => onEvent({ type: "leave" })} className="h-12 shrink-0 rounded-look px-3 text-[16px] font-semibold active:bg-chip">
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <Stepper row={item} at={at} value={value} onTurn={(way) => onEvent({ type: "step", steps: way })} />
                      <button type="button" onClick={() => onEvent({ type: "leave" })} className="ml-1 h-12 shrink-0 rounded-look bg-acc px-3.5 text-[16px] font-bold text-ink">
                        Done
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  aria-current={current ? "true" : undefined}
                  onClick={tap}
                  className={`flex h-full w-full items-center justify-between rounded-look px-4 ${current ? "bg-acc text-ink" : faded ? "text-fg/84 active:bg-chip" : "active:bg-chip"}`}
                >
                  <span className={`min-w-0 truncate text-[18px] ${faded && !current ? "font-normal" : "font-bold"}`}>{item.label}</span>
                  <span className={`ml-3 shrink-0 whitespace-nowrap text-[16px] ${faded && !current ? "font-normal" : "font-semibold"}`}>{value}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {more ? (
        // The next row shows through a veil, with an arrow between its name and its value: more below.
        <div aria-hidden="true" className="pointer-events-none absolute bottom-0 left-4 grid w-[404px] place-items-center bg-bk/16" style={{ height: PEEK_H }}>
          <svg viewBox="0 0 28 12" className="mt-2 h-3 w-7 fill-none stroke-current" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 2.5l10 7 10-7" />
          </svg>
        </div>
      ) : null}
    </>
  );
}

/** What a mascot stands on: a tint of the look's own, so that a pale one shows on a white card. */
const CHIP = "grid shrink-0 place-items-center rounded-look bg-fg/12";

/** The character the dial points at, large and awake, and how to see it if Buddies is off. */
function BuddyPreview({ values, switchLabel }: { values: PageState["values"]; switchLabel: string }) {
  const kind = mascotOf(values);
  return (
    <div className="absolute right-4 top-[66px] flex h-[364px] w-[228px] flex-col items-center justify-center gap-1 rounded-look border border-line bg-surface px-4 text-center">
      <div className={`${CHIP} mb-1 size-[194px]`}>
        <Mascot kind={kind} state="idle" size={170} />
      </div>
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
                withLooks ? "h-[176px] px-2.5" : "h-[150px] px-1.5"
              } ${pointed ? "ring-[3px] ring-acc ring-inset" : ""}`}
            >
              {withBuddies ? (
                <span className={`${CHIP} size-[86px]`}>
                  <Mascot kind={mascotOf({ ...state.values, buddy: index })} size={76} still />
                </span>
              ) : null}
              {withLooks && LOOKS[index] ? <LookPreview look={LOOKS[index].id} mode={modeOf(state.values)} width={160} /> : null}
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
      <p className="absolute inset-x-0 bottom-3 text-center text-[15px] font-medium text-sub">{helpLine(row, state)}</p>
    </>
  );
}

/** The card beside the list: what the row the dial is on stands at, what it does, and what to press. */
function RowCard({ row, state }: { row: Row; state: PageState }) {
  const at = chosen(row, state.values);
  const value = row.says?.(at, state.values) ?? row.options[at] ?? "";
  const buddies = buddiesOn(state.values);
  const look = row.id === "look" ? LOOKS[at] : undefined;
  const aboutBuddy = row.id === "buddyShows" || needsBuddies(row);
  return (
    <div className="absolute right-5 top-5 flex h-[440px] w-[332px] flex-col items-center rounded-look border border-line bg-surface px-4 pb-4 pt-5 text-center">
      <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-2.5">
        {look ? <LookPreview look={look.id} mode={modeOf(state.values)} width={296} /> : null}
        {aboutBuddy ? (
          <div className={`${CHIP} size-[172px]`}>
            <div className={buddies ? undefined : "opacity-45"}>
              <Mascot kind={mascotOf(state.values)} size={150} still={!buddies} />
            </div>
          </div>
        ) : null}
        <div className="mt-1 text-[15px] font-bold uppercase tracking-[1.4px] text-sub">{look ? `${row.label} ${at + 1} of ${row.options.length}` : row.label}</div>
        {value ? <div className="w-full truncate text-[34px] font-extrabold leading-[1.2] tracking-[-1px]">{value}</div> : null}
        {row.about ? <p className="text-balance text-[17px] font-medium leading-[1.35]">{row.about(state.values)}</p> : null}
      </div>
      <div className="shrink-0 whitespace-nowrap text-[14px] font-semibold text-sub">{helpLine(row, state)}</div>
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
            onClick={() => onEvent({ type: "leave" })}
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
            {row ? <RowCard row={row} state={drawn} /> : null}
          </>
        )}
      </div>
    </div>
  );
}
