import { awayLine, timerHint } from "../../components/lines";
import { Icon } from "../../components/Icon";
import {
  bigTime,
  inSession,
  LIMITS,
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
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";

/** The dial's highlight: a ring in the text colour, so it also shows round the accent button. */
const RING = "outline-offset-4 outline-fg data-focus:outline-4";
/** An outlined control: filled with the accent while it is pressed. */
const OUTLINED =
  "flex flex-none items-center justify-center rounded-full border-[1.5px] active:border-acc active:bg-acc active:text-ink disabled:pointer-events-none disabled:opacity-35";
/** The main button, a disc or a pill of the accent. */
const MAIN = "flex flex-none items-center justify-center rounded-full bg-acc font-bold text-ink active:bg-fg active:text-bk";

/** A round scale: `count` ticks, 6 degrees apart, the first at `from` degrees. Those before `lit` are in the accent. */
function Ticks({ size, length, count, from, lit, only }: { size: number; length: number; count: number; from: number; lit: number; only?: "lit" }) {
  const middle = size / 2;
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 size-full">
      {Array.from({ length: only ? lit : count }, (_, index) => (
        <line
          key={index}
          x1={middle}
          x2={middle}
          y1={0}
          y2={length}
          transform={`rotate(${from + index * 6} ${middle} ${middle})`}
          className={index < lit ? "stroke-acc" : "stroke-fg/30"}
          strokeWidth={index < lit ? 5 : 2.5}
        />
      ))}
    </svg>
  );
}

/** A knob turns from here to as far on the other side of the top, in degrees, past this many ticks. */
const KNOB_FROM = -132;
const KNOB_TICKS = 45;

/**
 * One of the two lengths, as a knob of the amplifier: its mark points at the length on the scale
 * round it. Open, the scale lights up to the mark, the ring round the knob takes the accent, and a
 * minus and a plus stand at the two ends of the scale, where nothing is otherwise.
 */
function Knob({ stop, actions }: { stop: LengthStop; actions: Actions }) {
  const { min, max } = LIMITS[stop.which];
  const share = Math.max(0, Math.min(1, (stop.minutes - min) / (max - min)));
  const parts = stop.value.split(" ");
  const stepper = `${OUTLINED} absolute bottom-0 size-[52px] border-fg/45 text-[28px] leading-none font-semibold`;
  return (
    <div className="relative h-[232px] w-64 flex-none">
      <button
        type="button"
        aria-label={stop.label}
        onClick={() => actions.openLength(stop.which)}
        data-focus={stop.focused || undefined}
        className={`absolute top-0 left-6 size-52 rounded-full outline-offset-3 ${stop.open ? "outline-4 outline-acc" : "outline-fg data-focus:outline-4"}`}
      >
        <Ticks size={208} length={11} count={KNOB_TICKS} from={KNOB_FROM} lit={stop.open ? Math.round(share * (KNOB_TICKS - 1)) + 1 : 0} />
        <span className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full shadow-knob" style={{ backgroundImage: "var(--st-knob-face)" }}>
          <span aria-hidden="true" data-knob-mark className="absolute inset-0" style={{ rotate: `${KNOB_FROM + share * -2 * KNOB_FROM}deg` }}>
            <i className="absolute top-1 left-1/2 -ml-[3px] h-3 w-1.5 rounded-full bg-acc" />
          </span>
          <span className="text-[18px] leading-6 font-bold text-fg">{stop.name}</span>
          {/* One height for every length, so nothing moves from "25 min" to "2 h 55 min". */}
          <span className="h-[60px] text-[18px] leading-[60px] font-bold whitespace-nowrap text-fg tabular-nums">
            {parts.map((part, index) => (
              <span key={index}>
                {index > 0 && " "}
                <span className={index % 2 > 0 ? "" : `font-extrabold ${parts.length > 2 ? "text-[34px]" : "text-[56px]"} ${stop.open ? "text-acc" : ""}`}>{part}</span>
              </span>
            ))}
          </span>
          <span className="h-3" />
        </span>
      </button>
      {stop.open && (
        <>
          <button type="button" aria-label="Shorter" disabled={!stop.canLess} onClick={() => actions.adjustLength(stop.which, -stop.step)} className={`${stepper} left-0`}>
            −
          </button>
          <button type="button" aria-label="Longer" disabled={!stop.canMore} onClick={() => actions.adjustLength(stop.which, stop.step)} className={`${stepper} right-0`}>
            +
          </button>
        </>
      )}
    </div>
  );
}

/**
 * A preset, as one of the amplifier's source switches: a small lamp, the two lengths and the name.
 * The one whose lengths are set has its lamp lit, its face filled, and its edge and its name in the text colour,
 * like a switch that is in. Nothing changes size between the two: same border, same type.
 */
function Switch({ stop, actions }: { stop: PresetStop; actions: Actions }) {
  return (
    <button
      type="button"
      aria-label={stop.spoken}
      aria-pressed={stop.active}
      data-focus={stop.focused || undefined}
      onClick={() => actions.usePreset(stop.id)}
      className={`group flex h-14 w-[168px] flex-none items-center gap-3 rounded-look border-[1.5px] pl-4 text-left active:border-acc active:bg-acc active:text-ink ${RING} ${stop.active ? "border-fg bg-chip" : "border-fg/30"}`}
    >
      <i aria-hidden="true" className={`size-3 flex-none rounded-full border-2 group-active:border-ink ${stop.active ? "border-acc bg-acc group-active:bg-ink" : "border-fg/45"}`} />
      <span className="flex min-w-0 flex-col">
        <span className="text-[20px] leading-6 font-bold whitespace-nowrap tabular-nums">{stop.label}</span>
        <span className={`text-[14px] leading-[18px] font-medium whitespace-nowrap group-active:text-ink ${stop.active ? "" : "text-sub"}`}>{stop.name}</span>
      </span>
    </button>
  );
}

/** Before a session: the front of an amplifier, with a row of preset switches, a knob for each length and Start beside them. */
function Setup({ pomodoro, actions, focus, hint, away }: Pick<ScreenProps, "pomodoro" | "actions" | "focus"> & { hint: string; away: string }) {
  return (
    <div data-parts className="grid grid-cols-[528px_1fr] gap-y-4">
      {/* The row of source switches, over the knobs. The place beside it, over Start, stays empty. */}
      <div role="group" aria-label="Presets" className="col-span-2 flex w-[528px] justify-between">
        {presetStops(pomodoro, focus).map((stop) => (
          <Switch key={stop.id} stop={stop} actions={actions} />
        ))}
      </div>
      <div className="flex justify-between">
        {lengthStops(pomodoro, focus).map((stop) => (
          <Knob key={stop.which} stop={stop} actions={actions} />
        ))}
      </div>
      {/* As high as the knobs, so its middle is level with theirs. */}
      <div className="flex h-52 items-center justify-end pr-3">
        <button type="button" onClick={() => actions.startSession()} data-focus={focus?.index === 2 || undefined} className={`${MAIN} ${RING} size-40 flex-col gap-1.5 text-[24px]`}>
          <Icon name="play" className="text-[40px]" />
          {primaryLabel(pomodoro)}
        </button>
      </div>
      <div className="min-w-0 text-center">
        <div className="truncate text-[19px] leading-7 font-semibold tabular-nums">
          {timerCaption(pomodoro)} · {REPEATS.toLowerCase()}
        </div>
        <div className="mt-1 h-[22px] text-[16px] leading-[22px] font-medium text-sub">{hint}</div>
        <div className="h-[22px] truncate text-[15px] leading-[22px] font-medium text-sub">{away}</div>
      </div>
      {/* Under Start, where no word or control ever is. */}
      <div data-buddy-spot data-buddy-at="bottom-right" className="h-[76px]" />
    </div>
  );
}

/**
 * During a session: the time left in a dial of ticks, and beside it the phase, what comes next and
 * the three controls. The two phases are the two sides of a record. Work is the plain dial with the
 * time gone swept round its rim. A break is the other side: warm, with grooves, and the ticks light
 * up one by one.
 */
function Session({ pomodoro, actions, focus, hint, away }: Pick<ScreenProps, "pomodoro" | "actions" | "focus"> & { hint: string; away: string }) {
  const spent = spentShare(pomodoro);
  // The dial is a clock: the share gone is the share of the circle swept in the accent.
  const sweep = `${Math.round(spent * 360 * 100) / 100}deg`;
  const time = bigTime(pomodoro.leftSec);
  const onBreak = pomodoro.phase === "break";
  const paused = pomodoro.state === "paused";
  return (
    <div data-parts className="grid grid-cols-[316px_1fr] items-center gap-10">
      <div className="relative size-[316px] flex-none rounded-full" style={{ backgroundImage: "var(--st-dial-ticks)" }}>
        <div className={`absolute inset-0 ${paused ? "opacity-45" : ""}`}>
          {onBreak ? (
            <Ticks size={316} length={14} count={60} from={0} lit={Math.ceil(spent * 60)} only="lit" />
          ) : (
            <div
              className="absolute inset-0 rounded-full"
              // The sweep is built here, not kept as a token: a token is worked out where the look
              // declares it, so an angle set on this element would never reach it.
              style={{
                backgroundImage: `conic-gradient(var(--st-acc) 0 ${sweep}, transparent ${sweep})`,
                maskImage: "var(--st-dial-sweep-mask)",
                WebkitMaskImage: "var(--st-dial-sweep-mask)",
              }}
            />
          )}
        </div>
        <div
          className="absolute inset-[14px] flex flex-col items-center justify-center rounded-full bg-bk text-center"
          style={onBreak ? { backgroundImage: "var(--st-dial-rest)" } : undefined}
        >
          <div className="text-[17px] leading-6 font-bold tracking-[1.6px] text-acc uppercase">{roundLine(pomodoro)}</div>
          <div
            role="timer"
            aria-label={time.spoken}
            className={`max-w-full text-[84px] leading-[1.08] font-extrabold tracking-normal whitespace-nowrap tabular-nums ${paused ? "text-sub" : ""}`}
          >
            {time.text}
            {time.unit && <span className="ml-1 text-[32px] tracking-normal">{time.unit}</span>}
          </div>
          {/* Always this high, so nothing moves when its words change. */}
          <div className="h-8">
            <span className={`inline-block rounded-full px-4 text-[17px] leading-8 ${paused ? "bg-fg font-bold text-bk" : "font-medium text-sub"}`}>{statusLine(pomodoro)}</span>
          </div>
        </div>
      </div>
      <div data-parts className="relative min-w-0">
        <div className="relative border-b border-rule pb-3">
          <div className="text-[64px] leading-[72px] font-extrabold tracking-[-1px]">{phaseName(pomodoro.phase)}</div>
          {/* The buddy stands on the line beside the name, and walks along as the phase goes by. */}
          <i aria-hidden="true" data-buddy-spot data-buddy-at="above" data-buddy-shift={spent} className="absolute right-0 -bottom-px left-[204px] h-0" />
        </div>
        <div className="mt-3 truncate text-[19px] leading-7 font-semibold text-sub tabular-nums">{nextLine(pomodoro)}</div>
        <div className="mt-[26px] flex items-center">
          <button
            type="button"
            onClick={() => actions.togglePomodoro()}
            data-focus={focus?.index === 0 || undefined}
            className={`${MAIN} ${RING} h-16 w-[148px] gap-2.5 text-[19px]`}
          >
            <Icon name={paused ? "play" : "pause"} />
            {primaryLabel(pomodoro)}
          </button>
          <button
            type="button"
            onClick={() => actions.skipPhase()}
            data-focus={focus?.index === 1 || undefined}
            className={`${OUTLINED} ${RING} ml-3.5 h-[60px] w-[104px] gap-2 border-fg/35 text-[17px] font-semibold`}
          >
            <Icon name="skip" className="text-[20px]" />
            Skip
          </button>
          {/* Apart from the others and quieter: nobody should end a session by a near miss. */}
          <button
            type="button"
            onClick={() => actions.askStop()}
            data-focus={focus?.index === 2 || undefined}
            className={`${OUTLINED} ${RING} ml-auto h-[60px] w-20 border-fg/15 text-[17px] font-semibold text-sub`}
          >
            Stop
          </button>
        </div>
        {/* Hung under the controls, so it takes no room and nothing moves when it comes or goes. */}
        <div className="absolute inset-x-0 top-full mt-4 text-[16px] leading-[22px] font-semibold text-sub">
          <div className="h-[22px]">{hint}</div>
          <div className="truncate">{away}</div>
        </div>
      </div>
    </div>
  );
}

/** Vinyl's Pomodoro screen: two knobs and Start before a session, and a dial of ticks during one. */
export function Pomodoro({ pomodoro, stats, actions, focus, pcOn, link, linkReason }: ScreenProps) {
  const words = { hint: timerHint(focus, pomodoro), away: awayLine({ pcOn, link, linkReason }, stats.pc) };
  const Layout = inSession(pomodoro) ? Session : Setup;
  return (
    <div className="flex h-full flex-col justify-center px-9 pt-2">
      <Layout pomodoro={pomodoro} actions={actions} focus={focus} {...words} />
    </div>
  );
}
