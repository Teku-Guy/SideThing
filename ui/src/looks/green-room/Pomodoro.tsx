import { Icon } from "../../components/Icon";
import { awayLine, timerHint } from "../../components/lines";
import { MiniPlayer } from "../../components/MiniPlayer";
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
  type LengthStop,
} from "../../data/pomodoro";
import { REPEATS } from "../../data/words";
import type { ScreenProps } from "../registry";

/** The dial's highlight: a ring in the text colour, so it never melts into the green button. */
const RING = "outline-offset-3 outline-fg data-focus:outline-4";
const PILL = `flex items-center justify-center gap-2.5 rounded-full font-bold whitespace-nowrap ${RING}`;
const MAIN = `${PILL} bg-acc text-ink active:opacity-75`;
const STEP = "grid size-16 place-items-center rounded-full bg-acc text-[34px] leading-none font-bold text-ink active:opacity-75 disabled:opacity-35";

/** Both layouts stand on the same lines, so Start turns into a session without a jump. */
const HEAD = "h-[74px] pb-3.5";
const MIDDLE = "h-[168px]";

type Props = Pick<ScreenProps, "pomodoro" | "actions" | "focus">;

/** A length with its figures large and its units small: "25 min", "2 h 55 min". */
function Figures({ value }: { value: string }) {
  return value.split(" ").map((word, index) => (
    <span key={index} className={/^[a-z]+$/.test(word) ? "text-[24px] tracking-normal" : ""}>
      {index > 0 && <span className="text-[24px]"> </span>}
      {word}
    </span>
  ));
}

/**
 * One of the two lengths. Closed, it is a card to press. Open, it wears the accent and has its plus
 * and minus, which stand where the closed card keeps the sign that it can be changed.
 */
function LengthCard({ stop, actions }: { stop: LengthStop; actions: ScreenProps["actions"] }) {
  const { which, step, open } = stop;
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={stop.label}
        aria-expanded={open}
        onClick={() => actions.openLength(which)}
        data-focus={stop.focused || undefined}
        className={`flex size-full flex-col justify-center rounded-look border border-fg/6 bg-card pt-3 pl-6 text-left shadow-card active:bg-chip ${
          open ? "outline-4 -outline-offset-1 outline-acc" : RING
        }`}
      >
        <span className="text-[22px] leading-[28px] font-bold text-sub">{stop.name}</span>
        <span className={`mt-1 text-[76px] leading-[84px] font-extrabold tracking-[-2px] whitespace-nowrap tabular-nums ${open ? "text-acc" : ""}`}>
          <Figures value={stop.value} />
        </span>
        {!open && (
          <svg viewBox="0 0 24 24" aria-hidden="true" className="absolute top-1/2 right-9 size-7 -translate-y-1/2 fill-none stroke-sub" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 9l5-5 5 5M7 15l5 5 5-5" />
          </svg>
        )}
      </button>
      {open && (
        <div className="absolute inset-y-0 right-4 flex flex-col-reverse justify-center gap-3">
          <button type="button" aria-label="Shorter" disabled={!stop.canLess} onClick={() => actions.adjustLength(which, -step)} className={STEP}>
            −
          </button>
          <button type="button" aria-label="Longer" disabled={!stop.canMore} onClick={() => actions.adjustLength(which, step)} className={STEP}>
            +
          </button>
        </div>
      )}
    </div>
  );
}

/** Before a session: how long to work, how long to rest, and Start. */
function Setup({ pomodoro, actions, focus }: Props) {
  const [work, rest] = lengthStops(pomodoro, focus);
  return (
    <>
      {/* Three ready pairs of lengths, where the lengths were written out: the cards say them anyway.
          Each is as wide as its own words, which never change, so nothing moves when one is taken. */}
      <div role="group" aria-label="Presets" className={`${HEAD} flex items-end gap-3 whitespace-nowrap`}>
        {presetStops(pomodoro, focus).map((stop) => (
          <button
            key={stop.id}
            type="button"
            aria-label={stop.spoken}
            aria-pressed={stop.active}
            data-focus={stop.focused || undefined}
            onClick={() => actions.usePreset(stop.id)}
            className={`${PILL} h-[52px] border-2 bg-chip pr-5 pl-3.5 active:bg-fg/25 ${stop.active ? "border-acc" : "border-transparent"}`}
          >
            {/* Chosen or not, as on a radio button: a tick on the accent, or an empty ring. */}
            <span className={`grid size-6 flex-none place-items-center rounded-full border-2 text-[16px] ${stop.active ? "border-acc bg-acc text-ink" : "border-fg/30"}`}>
              {stop.active && <Icon name="check" />}
            </span>
            <span className="text-[21px] tabular-nums">{stop.label}</span>
            <span className="text-[16px] font-medium text-sub">{stop.name}</span>
          </button>
        ))}
      </div>
      <div className={`${MIDDLE} grid grid-cols-[1fr_52px_1fr]`}>
        <LengthCard stop={work} actions={actions} />
        {/* One leads to the other and back again. */}
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7 place-self-center fill-none stroke-sub" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" />
        </svg>
        {/* The buddy stands on this card, and at the same place on the controls of a session. */}
        <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.8} className="grid">
          <LengthCard stop={rest} actions={actions} />
        </div>
      </div>
      <div className="mt-5 grid grid-cols-[1fr_52px_1fr] items-center">
        <button type="button" onClick={() => actions.startSession()} data-focus={focus?.index === 2 || undefined} className={`${MAIN} h-[70px] text-[26px]`}>
          <Icon name="play" />
          {primaryLabel(pomodoro)}
        </button>
        {/* Two lines of a fixed height each, so the hint may change or go and nothing moves. */}
        <div className="col-start-3 font-medium whitespace-nowrap text-sub">
          <div className="h-6 text-[18px] leading-6">{timerHint(focus, pomodoro)}</div>
          <div className="mt-1 h-[22px] text-[16px] leading-[22px]">{REPEATS}</div>
        </div>
      </div>
    </>
  );
}

/**
 * A session. Work is loud: a green name, heavy figures, a solid bar. A break is calm: thin figures,
 * a dashed bar, and a green glow over the whole screen (`data-resting`, in tokens.css).
 */
function Session({ pomodoro, actions, focus }: Props) {
  const resting = pomodoro.phase === "break";
  const paused = pomodoro.state === "paused";
  const time = bigTime(pomodoro.leftSec);
  return (
    <div data-resting={resting || undefined}>
      <div className={`${HEAD} flex items-end gap-4 whitespace-nowrap`}>
        <span className={`text-[46px] leading-[48px] font-extrabold tracking-[-1px] ${resting ? "" : "text-acc"}`}>{phaseName(pomodoro.phase)}</span>
        <span className="text-[24px] leading-[40px] font-bold text-sub tabular-nums">{roundLine(pomodoro)}</span>
      </div>
      <div className={`${MIDDLE} grid grid-cols-[1fr_272px] gap-6`}>
        <div className={`-ml-1 flex items-center text-[148px] leading-none tracking-[-2px] whitespace-nowrap tabular-nums ${resting ? "font-normal" : "font-extrabold"} ${paused ? "text-sub" : ""}`}>
          <span role="timer" aria-label={time.spoken}>
            {time.text}
          </span>
          {time.unit && <span className="ml-2 self-end pb-7 text-[44px] leading-none font-bold tracking-normal text-sub">{time.unit}</span>}
        </div>
        <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.743} className="grid grid-cols-2 grid-rows-[88px_64px] gap-4">
          <button type="button" onClick={() => actions.togglePomodoro()} data-focus={focus?.index === 0 || undefined} className={`${MAIN} col-span-2 text-[26px]`}>
            <Icon name={paused ? "play" : "pause"} />
            {primaryLabel(pomodoro)}
          </button>
          <button type="button" onClick={() => actions.skipPhase()} data-focus={focus?.index === 1 || undefined} className={`${PILL} bg-chip text-[20px] active:bg-fg/25`}>
            <Icon name="skip" />
            Skip
          </button>
          {/* No fill: it is there to be found, not to be hit. */}
          <button type="button" onClick={() => actions.askStop()} data-focus={focus?.index === 2 || undefined} className={`${PILL} border-2 border-fg/25 text-[20px] text-sub active:bg-fg/25`}>
            Stop
          </button>
        </div>
      </div>
      <div className={`mt-6 ${paused ? "opacity-50" : ""}`}>
        <ProgressBar value={spentShare(pomodoro)} label="Phase progress" fill="acc" thick className={resting ? "[&>div]:break-dashes" : ""} />
      </div>
      {/* Always this high, with a place of its own for the hint, so nothing moves when it comes. */}
      <div className="mt-3.5 grid h-7 grid-cols-[1fr_auto_1fr] items-center gap-4 text-[20px] whitespace-nowrap tabular-nums">
        <span className="flex items-center gap-2 font-bold">
          {paused && <Icon name="pause" />}
          {statusLine(pomodoro)}
        </span>
        <span className="text-[18px] font-bold text-acc">{timerHint(focus, pomodoro)}</span>
        <span className="text-right font-medium text-sub">{nextLine(pomodoro)}</span>
      </div>
    </div>
  );
}

/** The Pomodoro screen: two lengths and Start, or the session they make, above the mini player. */
export function PomodoroScreen({ pomodoro, media, stats, actions, focus, pcOn, link, linkReason, open }: ScreenProps) {
  const Part = inSession(pomodoro) ? Session : Setup;
  return (
    <div className="relative h-full px-7 pt-2.5">
      <Part pomodoro={pomodoro} actions={actions} focus={focus} />
      <MiniPlayer
        media={media}
        onToggle={() => actions.togglePlay()}
        actions={actions}
        onOpen={open ? () => open("now") : undefined}
        away={awayLine({ pcOn, link, linkReason }, stats.pc)}
      />
    </div>
  );
}
