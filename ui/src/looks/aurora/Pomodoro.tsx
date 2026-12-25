import { timerHint } from "../../components/lines";
import { Icon } from "../../components/Icon";
import { bigTime, inSession, lengthStops, nextLine, phaseMinutes, presetStops, primaryLabel, roundLine, sessionName, setupLine, skipLabel, spentShare, statusLine, type LengthStop, type PresetStop } from "../../data/pomodoro";
import type { PomodoroTimer } from "../../data/types";
import type { ScreenProps } from "../registry";

/** The timer ring: its box, the radius the stroke runs on, the stroke's width, and the length of
 *  the whole circle. How far the sweep has gone comes from the data. */
const RING = 308;
const RING_R = 149;
const RING_STROKE = 10;
const RING_C = 2 * Math.PI * RING_R;

/** A break is drawn as beads of light: this many fill the whole ring. */
const BEADS = 36;
const BEAD_STEP = RING_C / BEADS;
/** How long one bead's stroke is. Its round ends add half the stroke's width at each side. */
const BEAD = 9;

/** The open sky between the two arcs of the setup ring, from round end to round end. */
const ARC_GAP = 12;
/** The shortest arc of the setup ring, as a share of it: one minute of break beside three hours of work still shows. */
const SMALLEST_ARC = 0.07;

/** The dial's highlight: a gap of sky and then the ring, so it reads even on the white button. */
const FOCUS = "outline-offset-4 outline-acc data-focus:outline-4";

/** A glass control beside the main button: it fills with light while a finger is on it. */
const PILL = `flex h-[62px] flex-none items-center justify-center gap-2.5 rounded-full border border-control-line bg-chip bg-(image:--st-control-scrim) px-5 text-[17px] font-bold text-fg active:bg-fg/35 ${FOCUS}`;

/** A glass panel. Its fill is a gradient, so it is applied as an image. */
const GLASS = "border border-glass-line shadow-glass backdrop-blur-[24px]";
const GLASS_FILL = { backgroundImage: "var(--st-glass)" };

/** The dashes of a stroke that covers the first `length` px of the ring, whole or in beads. */
function dashesOf(length: number, beads: boolean): string {
  if (!beads) return `${length} ${RING_C}`;
  const parts: number[] = [];
  for (let from = 0; from < length; from += BEAD_STEP) parts.push(Math.min(BEAD, length - from), BEAD_STEP - BEAD);
  // The last space runs on past the end of the ring, so the dashes do not start over.
  parts[parts.length - 1] = RING_C;
  return parts.join(" ");
}

/** One arc of light on the ring, clockwise from `from` px past the top. */
function Arc({ from = 0, length, rest, quiet = false }: { from?: number; length: number; rest: boolean; quiet?: boolean }) {
  return (
    <circle
      cx={RING / 2}
      cy={RING / 2}
      r={RING_R}
      fill="none"
      strokeWidth={RING_STROKE}
      stroke={rest ? "var(--st-ring-rest)" : "url(#aurora-pomo-ring)"}
      strokeLinecap="round"
      strokeDasharray={dashesOf(length, rest)}
      transform={from ? `rotate(${(from / RING_C) * 360} ${RING / 2} ${RING / 2})` : undefined}
      className={quiet ? "opacity-55" : undefined}
    />
  );
}

/** Before a session the ring is the loop itself: one round, shared out between work and the break. */
function LoopArcs({ pomodoro }: { pomodoro: PomodoroTimer }) {
  const work = phaseMinutes(pomodoro, "work");
  const rest = phaseMinutes(pomodoro, "break");
  if (!(work > 0 && rest > 0)) return null;
  const share = Math.max(SMALLEST_ARC, Math.min(1 - SMALLEST_ARC, work / (work + rest)));
  const lost = ARC_GAP + RING_STROKE;
  return (
    <>
      <Arc from={lost / 2} length={share * RING_C - lost} rest={false} />
      <Arc from={share * RING_C + lost / 2} length={(1 - share) * RING_C - lost} rest />
    </>
  );
}

/** A line drawing on a length card: the minus, the plus, and the arrows that say it can be changed. */
function Sign({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`size-7 fill-none stroke-current ${className}`} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/**
 * One of the two lengths: a glass card that is a button all over. Open, it is lit in the accent and
 * has its minus and plus, whose place is kept free while it is closed.
 */
function LengthCard({ stop, actions }: { stop: LengthStop; actions: ScreenProps["actions"] }) {
  const { which, open } = stop;
  const step = "grid size-14 place-items-center rounded-full border border-ink/25 bg-ink/10 active:bg-ink/30 disabled:opacity-35";
  return (
    <div className="relative h-[74px]">
      <button
        type="button"
        aria-label={stop.label}
        aria-expanded={open}
        onClick={() => actions.openLength(which)}
        data-focus={stop.focused || undefined}
        className={`flex size-full items-center gap-4 rounded-[22px] pr-[150px] pl-5 text-left ${GLASS} ${open ? "bg-acc text-ink" : "text-fg active:bg-fg/20"} ${FOCUS}`}
        style={open ? undefined : GLASS_FILL}
      >
        {/* The same light as this length has on the ring: whole for work, in beads for the break. */}
        <i
          aria-hidden="true"
          className={`h-[38px] w-1.5 flex-none rounded-full ${which === "break" ? "break-dashes-y" : ""}`}
          style={{ background: open ? "currentColor" : which === "break" ? "var(--st-ring-rest)" : "linear-gradient(var(--st-ring-sweep-a), var(--st-ring-sweep-b))" }}
        />
        <span className="min-w-0">
          <span className={`block text-[16px] leading-[18px] font-semibold ${open ? "" : "text-sub"}`}>{stop.name}</span>
          <span className="block text-[34px] leading-[38px] font-extrabold tracking-[-1px] whitespace-nowrap tabular-nums">{stop.value}</span>
        </span>
        {!open && <Sign d="M7 9.5l5-5 5 5M7 14.5l5 5 5-5" className="absolute right-6 text-sub" />}
      </button>
      {open && (
        <div className="absolute inset-y-0 right-3.5 flex items-center gap-2.5 text-ink">
          <button type="button" aria-label="Shorter" disabled={!stop.canLess} onClick={() => actions.adjustLength(which, -stop.step)} className={step}>
            <Sign d="M5 12h14" />
          </button>
          <button type="button" aria-label="Longer" disabled={!stop.canMore} onClick={() => actions.adjustLength(which, stop.step)} className={step}>
            <Sign d="M5 12h14M12 5v14" />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * One of the three presets: a small pane of glass, quieter than the lengths under it. The one whose
 * lengths are set is lit from within and its mark is filled, so it is told by more than a colour.
 * Fill, edge and mark change only in colour, so nothing moves when another one becomes the set one.
 */
function PresetChip({ stop, actions }: { stop: PresetStop; actions: ScreenProps["actions"] }) {
  return (
    <button
      type="button"
      aria-label={stop.spoken}
      aria-pressed={stop.active}
      data-focus={stop.focused || undefined}
      onClick={() => actions.usePreset(stop.id)}
      className={`flex h-[50px] min-w-0 flex-1 items-center justify-center gap-2 rounded-[18px] border text-left text-fg shadow-glass backdrop-blur-[24px] active:bg-fg/20 ${
        stop.active ? "border-(color:--st-preset-on-line)" : "border-glass-line"
      } ${FOCUS}`}
      style={{ backgroundImage: stop.active ? "var(--st-preset-on)" : "var(--st-glass)" }}
    >
      <i aria-hidden="true" className={`grid size-4 flex-none place-items-center rounded-full border-2 ${stop.active ? "border-fg" : "border-fg/45"}`}>
        <i className={`size-2 rounded-full bg-fg ${stop.active ? "" : "opacity-0"}`} />
      </i>
      <span className="min-w-0">
        <span className="block text-[18px] leading-5 font-extrabold whitespace-nowrap tabular-nums">{stop.label}</span>
        <span className="block text-[14px] leading-4 font-semibold whitespace-nowrap text-sub">{stop.name}</span>
      </span>
    </button>
  );
}

/**
 * Aurora's Pomodoro screen: a ring of light around the time on the left, and on the right what it is
 * about, over the controls. Before a session the ring shows one round of the loop and the right side holds the
 * three presets, the two lengths and Start. During one the ring fills as the phase goes by, and the right side names the
 * phase and the next one over Pause, Skip and Stop. Every part keeps its place from one state to the next.
 * A break fills the ring in beads and turns the sky teal (`data-aurora-rest`, in tokens.css). The sky
 * itself belongs to the look's Backdrop.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const session = inSession(pomodoro);
  const paused = pomodoro.state === "paused";
  const rest = session && pomodoro.phase === "break";
  const spent = spentShare(pomodoro);
  const time = bigTime(pomodoro.leftSec);
  const primary = primaryLabel(pomodoro);
  const hint = timerHint(focus, pomodoro);
  const stops = lengthStops(pomodoro, focus);
  const setting = stops.some((stop) => stop.open);

  return (
    <div data-aurora-rest={rest || undefined} className="relative h-full">
      <div className="absolute top-[66px] left-8 size-[308px]">
        <svg width={RING} height={RING} className="block -rotate-90" aria-hidden="true">
          <defs>
            {/* The ring is turned a quarter back, so this runs from its top left to its bottom right: the
                sweep starts bright at the top, and a full ring meets itself in the same colour. */}
            <linearGradient id="aurora-pomo-ring" gradientUnits="userSpaceOnUse" x1={RING} y1="0" x2="0" y2={RING}>
              <stop offset="0.25" stopColor="var(--st-ring-sweep-a)" />
              <stop offset="0.75" stopColor="var(--st-ring-sweep-b)" />
            </linearGradient>
          </defs>
          <circle cx={RING / 2} cy={RING / 2} r={RING_R} strokeWidth={RING_STROKE} style={{ stroke: "var(--st-ring-track)", fill: "var(--st-ring-well)" }} />
          {/* Left out at 0: the round ends would draw a dot. */}
          {session ? spent > 0 && <Arc length={spent * RING_C} rest={rest} quiet={paused} /> : <LoopArcs pomodoro={pomodoro} />}
        </svg>

        {/* Every line has its own fixed place, so nothing moves from one state to the next. */}
        <div className="absolute inset-x-0 top-[82px] flex flex-col items-center text-center">
          <div className="h-6 text-[18px] leading-6 font-bold text-sub">{session ? roundLine(pomodoro) : statusLine(pomodoro)}</div>
          <div className={`flex h-[90px] items-center text-[82px] leading-none font-extrabold tracking-[-3px] tabular-nums ${paused ? "text-fg/60" : ""}`}>
            <span role="timer" aria-label={time.spoken} className="whitespace-nowrap">
              {time.text}
              {time.unit && <span className="ml-2 text-[34px] tracking-normal">{time.unit}</span>}
            </span>
          </div>
          <div
            className={`mt-1 flex h-9 items-center rounded-full text-[18px] ${paused ? "bg-acc px-4 font-bold text-ink" : "font-semibold text-sub"}`}
          >
            {session ? statusLine(pomodoro) : setupLine(pomodoro)}
          </div>
        </div>
      </div>

      <div className="absolute top-[66px] right-7 left-[378px]">
        {session ? (
          <div data-buddy-spot data-buddy-at="above" data-buddy-shift={spent} className={`flex h-[220px] flex-col rounded-[22px] px-6 ${GLASS}`} style={GLASS_FILL}>
            <div className={`flex grow items-center text-[68px] leading-none font-extrabold tracking-[-2px] ${paused ? "text-fg/60" : ""}`}>{sessionName(pomodoro)}</div>
            <div className="flex h-[58px] flex-none items-center border-t border-fg/12 text-[20px] font-semibold whitespace-nowrap text-sub">{nextLine(pomodoro)}</div>
          </div>
        ) : (
          <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.5} className="flex h-[220px] flex-col">
            <div role="group" aria-label="Presets" className="mb-3 flex gap-2.5">
              {presetStops(pomodoro, focus).map((stop) => (
                <PresetChip key={stop.id} stop={stop} actions={actions} />
              ))}
            </div>
            <div className="flex flex-col gap-2.5">
              {stops.map((stop) => (
                <LengthCard key={stop.which} stop={stop} actions={actions} />
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 flex h-[72px] items-center gap-3.5">
          {session ? (
            <>
              <button
                type="button"
                aria-label={primary}
                onClick={() => actions.togglePomodoro()}
                data-focus={focus?.index === 0 || undefined}
                className={`grid size-[72px] flex-none place-items-center rounded-full bg-acc text-[30px] text-ink shadow-play active:opacity-75 ${FOCUS}`}
              >
                <Icon name={paused ? "play" : "pause"} />
              </button>
              <button type="button" aria-label={skipLabel(pomodoro)} onClick={() => actions.skipPhase()} data-focus={focus?.index === 1 || undefined} className={PILL}>
                <Icon name="skip" />
                {skipLabel(pomodoro)}
              </button>
              {/* Ends the whole session, so it stands apart from the two that do not. */}
              <button type="button" aria-label="Stop" onClick={() => actions.askStop()} data-focus={focus?.index === 2 || undefined} className={`${PILL} ml-auto`}>
                <Icon name="stop" className="text-[22px]" />
                Stop
              </button>
            </>
          ) : (
            /* While a length is open the light is on that card: a press of the dial keeps it and does not start. */
            <button
              type="button"
              aria-label={primary}
              onClick={() => actions.startSession()}
              data-focus={focus?.index === 2 || undefined}
              className={`flex size-full items-center justify-center gap-3 rounded-full text-[26px] font-extrabold ${
                setting ? "border border-control-line bg-chip bg-(image:--st-control-scrim) text-fg active:bg-fg/35" : "bg-acc text-ink shadow-play active:opacity-75"
              } ${FOCUS}`}
            >
              <Icon name="play" />
              {primary}
            </button>
          )}
        </div>

        <div className="mt-3 flex h-8 justify-center">
          {hint && <div className="flex items-center rounded-full bg-(image:--st-hint-scrim) px-4 text-[16px] font-semibold whitespace-nowrap text-sub">{hint}</div>}
        </div>
      </div>
    </div>
  );
}
