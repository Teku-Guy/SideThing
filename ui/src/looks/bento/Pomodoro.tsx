import { Fragment } from "react";
import { awayLine, timerHint } from "../../components/lines";
import { Icon, type IconName } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import {
  bigTime,
  inSession,
  lengthStops,
  nextLine,
  phaseName,
  presetStops,
  primaryLabel,
  roundLine,
  spentShare,
  statusLine,
  timerCaption,
  type LengthStop,
  type PresetStop,
} from "../../data/pomodoro";
import { REPEATS } from "../../data/words";
import type { ScreenProps } from "../registry";
import { CARD, GpuCard, LABEL, MusicCard, PcOffCard } from "./MiniCard";

/** The dial's highlight round a card. The cards stand 10 px apart, so it fits between them. */
const RING = "outline-offset-2 outline-acc data-focus:outline-3";
/** The minus and plus of an open length. */
const STEP =
  "grid size-[72px] place-items-center rounded-[18px] bg-acc text-[38px] leading-none font-bold text-ink active:bg-acc/75 disabled:bg-chip disabled:text-sub";
/** A wash of the accent over a card: a length that is open, and the time in a break. */
const WASH = "bg-(--st-card-wash)!";

/** "1 h 30 min" with its figures large and its units small. The words stay as the helper wrote them. */
function Length({ value }: { value: string }) {
  return (
    <span className="block text-[26px] leading-none font-bold whitespace-nowrap text-sub">
      {value.split(" ").map((word, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          {/^[a-z]/.test(word) ? word : <span className="text-[70px] font-extrabold tracking-[-2.5px] text-fg tabular-nums">{word}</span>}
        </Fragment>
      ))}
    </span>
  );
}

/**
 * One of the two lengths: a card that is a button as a whole. Open, it is washed in the accent and its
 * minus and plus stand at its right end, where a closed card keeps the room free. So nothing moves.
 */
function LengthCard({ stop, actions }: { stop: LengthStop } & Pick<ScreenProps, "actions">) {
  return (
    <div className="relative min-h-0">
      <button
        type="button"
        aria-label={stop.label}
        aria-expanded={stop.open}
        onClick={() => actions.openLength(stop.which)}
        data-focus={stop.focused || undefined}
        className={`${CARD} ${RING} flex size-full flex-col justify-between px-6 pt-3.5 pb-3 text-left ${stop.open ? WASH : "active:bg-fg/14"}`}
      >
        <span className={`${LABEL} text-[16px]! ${stop.open ? "text-acc" : "text-sub"}`}>{stop.name}</span>
        <Length value={stop.value} />
        {/* Up and down: this can be changed. The minus and plus take its place. */}
        {!stop.open && (
          <span aria-hidden="true" className="absolute top-1/2 right-6 grid size-14 -translate-y-1/2 place-items-center rounded-full bg-chip text-sub">
            <svg viewBox="0 0 24 24" className="size-7 fill-none stroke-current" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4" />
            </svg>
          </span>
        )}
      </button>
      {stop.open && (
        <div className="absolute inset-y-0 right-5 flex items-center gap-2.5">
          <button type="button" aria-label="Shorter" disabled={!stop.canLess} onClick={() => actions.adjustLength(stop.which, -stop.step)} className={STEP}>
            −
          </button>
          <button type="button" aria-label="Longer" disabled={!stop.canMore} onClick={() => actions.adjustLength(stop.which, stop.step)} className={STEP}>
            +
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * A preset: a small card of the tray, above the two lengths it sets. The one whose lengths the timer
 * has is washed in the accent, edged with it and ticked. The tick's place is always kept and the
 * edge is always there, so nothing moves when another one is used.
 */
function PresetChip({ stop, actions }: { stop: PresetStop } & Pick<ScreenProps, "actions">) {
  return (
    <button
      type="button"
      aria-label={stop.spoken}
      aria-pressed={stop.active}
      onClick={() => actions.usePreset(stop.id)}
      data-focus={stop.focused || undefined}
      className={`flex min-w-0 items-center justify-center gap-2 rounded-[14px] border whitespace-nowrap shadow-card ${RING} ${
        stop.active ? `border-acc ${WASH} active:bg-acc/30!` : "border-fg/6 bg-card active:bg-fg/14"
      }`}
    >
      <Icon name="check" className={`-ml-1 text-[18px] text-acc [stroke-width:3] ${stop.active ? "" : "opacity-0"}`} />
      <b className="text-[20px] font-extrabold tracking-[-0.3px] tabular-nums">{stop.label}</b>
      <span className={`text-[14px] font-semibold ${stop.active ? "text-fg" : "text-sub"}`}>{stop.name}</span>
    </button>
  );
}

/** Start, Pause and Resume: the one card filled with the accent, always in the same place. */
function MainCard({ label, focused, onPress }: { label: ReturnType<typeof primaryLabel>; focused: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      data-focus={focused || undefined}
      className="flex min-h-0 flex-col items-center justify-center gap-1.5 rounded-look bg-acc text-[30px] leading-[1.2] font-extrabold tracking-[-0.5px] text-ink outline-offset-2 outline-fg active:bg-acc/75 data-focus:outline-3"
    >
      <Icon name={label === "Pause" ? "pause" : "play"} className="text-[48px]" />
      {label}
    </button>
  );
}

/** Skip and Stop: a small card with a sign over its word. */
function SideCard({ label, icon, quiet = false, focused, onPress }: { label: string; icon: IconName; quiet?: boolean; focused: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      data-focus={focused || undefined}
      className={`flex min-w-0 flex-col items-center justify-center gap-2 rounded-look border text-[18px] font-bold active:bg-fg/14 ${RING} ${
        quiet ? "border-line text-sub" : "border-fg/6 bg-card shadow-card"
      }`}
    >
      <Icon name={icon} className="text-[32px]" />
      {label}
    </button>
  );
}

/** The small card at the left of the bottom row: what the timer is going to do. */
function PlanCard({ title, line, large = false }: { title: string; line: string; large?: boolean }) {
  return (
    <div className={`${CARD} flex flex-col justify-center gap-1 px-6`}>
      <b className={`block truncate leading-[1.2] tabular-nums ${large ? "text-[26px] font-extrabold tracking-[-0.5px]" : "text-[16px] font-bold"}`}>{title}</b>
      <span className="block truncate text-[16px] font-medium text-sub tabular-nums">{line}</span>
    </div>
  );
}

/**
 * Bento's Pomodoro screen: a tray of cards that keep their places. At the left what the timer is
 * about: before a session the presets over its two lengths, during one the time. At the right what can be done, with
 * the main button always at the top. Along the bottom the plan, and a little of what the PC is doing.
 */
export function Pomodoro({ pomodoro, media, stats, actions, focus, pcOn, link, linkReason, open }: ScreenProps) {
  const away = awayLine({ pcOn, link, linkReason }, stats.pc);
  const session = inSession(pomodoro);
  const paused = pomodoro.state === "paused";
  const resting = pomodoro.phase === "break";
  const spent = spentShare(pomodoro);
  const time = bigTime(pomodoro.leftSec);
  const hint = timerHint(focus, pomodoro);
  const primary = primaryLabel(pomodoro);
  // The buddy stands on the edge of the bottom row of cards, which is 752 px wide. In a session it
  // walks just under the bar, which starts 25 px in and is 456 px long, and stays within the time's
  // card. Before one it waits under Start, below the hint.
  const buddyAt = (session ? Math.max(44, Math.min(462, 25 + spent * 456)) : 634) / 752;

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-2.5 px-6 pt-2.5 pb-3.5">
      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_236px] gap-2.5">
        {session ? (
          <div className={`${CARD} px-6 pt-4 ${resting ? WASH : ""}`}>
            <div className="flex h-10 items-center justify-between gap-3">
              <span className="text-[34px] leading-none font-extrabold tracking-[-0.5px] text-acc">{phaseName(pomodoro.phase)}</span>
              <span className={`${LABEL} flex-none text-[16px]! ${paused ? "rounded-full bg-fg px-4 py-1.5 text-bk" : resting ? "text-fg" : "text-sub"}`}>{statusLine(pomodoro)}</span>
            </div>
            {/* The first digit stands over the left end of the bar. */}
            <div
              role="timer"
              aria-label={time.spoken}
              className={`-ml-2 h-[160px] text-[152px] leading-[160px] font-extrabold tracking-[-3px] whitespace-nowrap tabular-nums ${paused ? "text-sub" : ""}`}
            >
              {time.text}
              {time.unit && <span className="ml-3 text-[48px] tracking-normal text-sub">{time.unit}</span>}
            </div>
            <ProgressBar value={spent} label="Phase progress" fill="acc" thick className={`mt-1 bg-fg/20! ${resting ? "[&>div]:break-dashes" : ""}`} />
            {/* Always there, so nothing moves. The buddy is far to its left whenever it says something. */}
            <div className="mt-4 h-6 text-right text-[16px] font-semibold text-soft">{hint}</div>
          </div>
        ) : (
          <div className="grid min-h-0 grid-rows-[52px_minmax(0,1fr)_minmax(0,1fr)] gap-2.5">
            {/* The middle one has the longest name, so it is the widest. */}
            <div role="group" aria-label="Presets" className="grid min-w-0 grid-cols-[1fr_1.3fr_1fr] gap-2.5">
              {presetStops(pomodoro, focus).map((stop) => (
                <PresetChip key={stop.id} stop={stop} actions={actions} />
              ))}
            </div>
            {lengthStops(pomodoro, focus).map((stop) => (
              <LengthCard key={stop.which} stop={stop} actions={actions} />
            ))}
          </div>
        )}
        <div className="grid min-h-0 grid-rows-2 gap-2.5">
          <MainCard
            label={primary}
            focused={focus?.index === (session ? 0 : 2)}
            onPress={() => (session ? actions.togglePomodoro() : actions.startSession())}
          />
          {session ? (
            <div className="grid min-h-0 grid-cols-[1fr_96px] gap-2.5">
              <SideCard label="Skip" icon="skip" focused={focus?.index === 1} onPress={() => actions.skipPhase()} />
              <SideCard label="Stop" icon="stop" quiet focused={focus?.index === 2} onPress={() => actions.askStop()} />
            </div>
          ) : (
            // Two short lines, broken after the dot. The room under them is the buddy's.
            <div className="pt-3 text-center text-[18px] leading-[1.35] font-semibold text-sub">
              {hint.split(/(?<=·) /).map((part, i) => (
                <Fragment key={i}>
                  {i > 0 && " "}
                  <span className="block">{part}</span>
                </Fragment>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="grid min-h-0 grid-cols-[290px_minmax(0,1fr)_190px] gap-2.5" data-buddy-spot data-buddy-at="above" data-buddy-shift={buddyAt}>
        {session ? (
          <PlanCard large title={roundLine(pomodoro)} line={nextLine(pomodoro)} />
        ) : (
          <PlanCard title={timerCaption(pomodoro)} line={REPEATS} />
        )}
        {away ? (
          <PcOffCard away={away} className="col-span-2" />
        ) : (
          <>
            <MusicCard media={media} actions={actions} open={open} />
            <GpuCard stats={stats} open={open} />
          </>
        )}
      </div>
    </div>
  );
}
