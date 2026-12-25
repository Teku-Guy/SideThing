import { timerHint } from "../../components/lines";
import { Icon } from "../../components/Icon";
import { bigTime, inSession, lengthStops, nextLine, phaseLengthText, presetStops, primaryLabel, roundLine, sessionName, setupLine, skipLabel, spentShare, statusLine, type LengthStop, type PresetStop } from "../../data/pomodoro";
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";

/** The dial's highlight: a thick ring that stands clear of what it is round, so it also reads round the white Start. */
const RING = "outline-offset-3 outline-acc data-focus:outline-4";

/** The one filled button of the screen: Start, Pause or Resume. */
const MAIN = `lg-main flex h-[60px] flex-none items-center justify-center gap-2.5 rounded-full bg-acc text-[20px] font-bold text-ink [box-shadow:var(--st-lift)] [text-shadow:none] ${RING}`;

/**
 * How near an end of the bar the buddy's middle may come, as a share of its width: half of the
 * buddy, and a little for the round end of the glass. Nearer than that it would hang off it.
 */
const WALK_END = 0.12;

/** Where the parts of a length go in the row: the minus, the lens and the plus. The two lengths share the place between them, as only one is open. */
const PLACES = {
  work: { less: "col-start-1", lens: "col-start-2", more: "col-start-3" },
  break: { less: "col-start-3", lens: "col-start-4", more: "col-start-5" },
} as const;

/** Minus or plus: a bead of glass beside the lens that is open. */
function Bead({ label, sign, enabled, place, onClick }: { label: string; sign: string; enabled: boolean; place: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} disabled={!enabled} onClick={onClick} className={`lg lg-small row-start-1 size-[60px] rounded-full text-[34px] leading-none font-semibold ${place}`}>
      <span className={enabled ? "" : "opacity-40"}>{sign}</span>
    </button>
  );
}

/**
 * One of the three presets: a low pill of glass with its two lengths over its name. In front of them
 * is a bead, empty on two and filled with a tick on the one whose lengths the timer has, and that
 * one's rim is lit all the way round (`lg-picked`). Every chip keeps the bead's place, so nothing
 * shifts when another becomes the one in use.
 */
function PresetChip({ stop, actions }: { stop: PresetStop; actions: Actions }) {
  return (
    <button
      type="button"
      aria-label={stop.spoken}
      aria-pressed={stop.active}
      data-focus={stop.focused || undefined}
      onClick={() => actions.usePreset(stop.id)}
      className={`lg lg-small flex h-[52px] w-[188px] flex-none items-center gap-3 rounded-full pr-4 pl-4 text-left ${stop.active ? "lg-picked" : ""} ${RING}`}
    >
      <span aria-hidden="true" className={`flex size-6 flex-none items-center justify-center rounded-full border-2 text-ink [text-shadow:none] ${stop.active ? "border-acc bg-acc" : "border-fg/70"}`}>
        {stop.active && <Icon name="check" className="text-[17px]" />}
      </span>
      <span className="block min-w-0">
        <span className="block text-[19px] leading-[22px] font-bold whitespace-nowrap tabular-nums">{stop.label}</span>
        <span className="block text-[14px] leading-[18px] font-semibold whitespace-nowrap">{stop.name}</span>
      </span>
    </button>
  );
}

/**
 * One of the two lengths, as a lens of glass with the figure in it and its unit under that. The
 * open one is filled white, so it reads as lit, and has a minus and a plus beside it, whose places
 * are kept free while it is closed.
 */
function LengthLens({ stop, actions }: { stop: LengthStop; actions: Actions }) {
  const place = PLACES[stop.which];
  // "25 min" is a large 25 over its unit, and "2 h 55 min" a smaller "2 h 55" over it.
  const words = stop.value.split(" ");
  const unit = words.length > 1 ? words.pop() : "";
  return (
    <>
      {stop.open && <Bead label="Shorter" sign="−" enabled={stop.canLess} place={place.less} onClick={() => actions.adjustLength(stop.which, -stop.step)} />}
      <button
        type="button"
        aria-label={stop.label}
        data-focus={stop.focused || undefined}
        onClick={() => actions.openLength(stop.which)}
        className={`lg lg-lens row-start-1 size-[224px] rounded-full text-center font-bold ${place.lens} ${stop.open ? "on" : "lg-blur"} ${RING}`}
      >
        <span className="block">
          <span className="block text-[24px] leading-[30px]">{stop.name}</span>
          <span className={`flex h-[96px] items-center justify-center gap-2 leading-none whitespace-nowrap tabular-nums ${words.length > 1 ? "text-[60px]" : "text-[96px]"}`}>
            {words.map((word, at) => (
              <span key={at} className={at % 2 ? "self-center pt-5 text-[28px]" : "tracking-[-2px]"}>
                {word}{" "}
              </span>
            ))}
          </span>
          <span className="block h-[30px] text-[24px] leading-[30px] font-semibold">{unit}</span>
        </span>
      </button>
      {stop.open && <Bead label="Longer" sign="+" enabled={stop.canMore} place={place.more} onClick={() => actions.adjustLength(stop.which, stop.step)} />}
    </>
  );
}

/** Before a session: the three presets in a row as wide as the pill, the two lengths side by side under them, and Start in a long pill of glass at the foot. */
function Setup({ pomodoro, actions, focus }: Pick<ScreenProps, "pomodoro" | "actions" | "focus">) {
  const stops = lengthStops(pomodoro, focus);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3.5 pt-2 [text-shadow:var(--st-text-shadow)]">
      <div role="group" aria-label="Presets" className="flex gap-3">
        {presetStops(pomodoro, focus).map((stop) => (
          <PresetChip key={stop.id} stop={stop} actions={actions} />
        ))}
      </div>
      <div className="grid grid-cols-[60px_224px_60px_224px_60px] items-center gap-x-4">
        {stops.map((stop) => (
          <LengthLens key={stop.which} stop={stop} actions={actions} />
        ))}
      </div>
      {/* In the middle of the screen, so that the buddy has its place at the end of it and nothing looks missing without one. */}
      <div data-buddy-spot data-buddy-at="right" className="lg lg-small flex h-20 w-[588px] items-center justify-between rounded-full pr-2.5 pl-8">
        <div className="min-w-0">
          <div className="text-[19px] leading-[26px] font-bold">{setupLine(pomodoro)}</div>
          <div className="h-[22px] text-[16px] leading-[22px] font-semibold whitespace-nowrap">{timerHint(focus, pomodoro)}</div>
        </div>
        <button type="button" data-focus={focus?.index === 2 || undefined} onClick={() => actions.startSession()} className={`${MAIN} w-[216px]`}>
          <Icon name="play" className="text-[26px]" />
          {primaryLabel(pomodoro)}
        </button>
      </div>
    </div>
  );
}

/**
 * During a session: the time in the lens, and beside it a pane with the phase and how far it has
 * gone, what comes next, and the controls. While work runs the pane is lit white. In a break the
 * lens and the pane are sea-green glass and the bar is dashed. Paused, the light in the pane is out.
 */
function Session({ pomodoro, actions, focus }: Pick<ScreenProps, "pomodoro" | "actions" | "focus">) {
  const time = bigTime(pomodoro.leftSec);
  const spent = spentShare(pomodoro);
  const hint = timerHint(focus, pomodoro);
  const paused = pomodoro.state === "paused";
  const rest = pomodoro.phase === "break";
  const glass = rest ? "lg-rest" : "";
  return (
    <div className="grid h-full grid-cols-[296px_1fr] items-center gap-[30px] px-7 pt-2 [text-shadow:var(--st-text-shadow)]">
      <div className={`lg lg-lens lg-blur size-[296px] rounded-full text-center ${glass}`}>
        {/* `lg` places its own children, so what is laid out by hand sits one level further in. */}
        <div className="size-full">
          <div className="absolute inset-x-4 top-[62px]">
            <div className="text-[20px] leading-[26px] font-bold">{roundLine(pomodoro)}</div>
            <div
              role="timer"
              aria-label={time.spoken}
              className={`h-[96px] text-[84px] leading-[96px] font-bold tracking-[-1px] whitespace-nowrap tabular-nums ${paused ? "text-fg/70" : ""}`}
            >
              {time.text}
              {time.unit && <span className="ml-1 text-[34px] leading-none tracking-normal"> {time.unit}</span>}
            </div>
            <div className="flex h-8 justify-center text-[18px] leading-8 font-semibold">
              <span className={paused ? "rounded-full bg-acc px-4 font-bold text-ink [text-shadow:none]" : ""}>{statusLine(pomodoro)}</span>
            </div>
            <div className="mt-2 h-6 text-[16px] leading-6 font-bold">{hint}</div>
          </div>
        </div>
      </div>
      <div className="min-w-0">
        <div
          data-buddy-spot
          data-buddy-at="above"
          data-buddy-shift={Math.max(WALK_END, Math.min(1 - WALK_END, spent))}
          className={`lg h-[108px] rounded-[34px] px-7 pt-4 ${glass} ${rest || paused ? "" : "on"}`}
        >
          <div className="flex items-baseline justify-between leading-[48px] font-bold">
            <span className="text-[38px] tracking-[-0.5px]">{sessionName(pomodoro)}</span>
            <span className="text-[20px] tabular-nums">{phaseLengthText(pomodoro)}</span>
          </div>
          <div aria-hidden="true" className={`mt-3 h-3 ${paused ? "opacity-60" : ""}`}>
            <i className="absolute inset-0 rounded-full bg-current opacity-25" />
            {/* A bar as long as its track, slid in from the left. The dashes stay where they are. */}
            <i className={`absolute inset-0 overflow-hidden rounded-full ${rest ? "break-dashes" : ""}`}>
              <i className="block size-full rounded-full bg-current" style={{ transform: `translateX(${(spent - 1) * 100}%)` }} />
            </i>
          </div>
        </div>
        <div className="lg lg-small mt-2.5 h-12 truncate rounded-full px-7 text-[18px] leading-[48px] font-semibold">{nextLine(pomodoro)}</div>
        <div className="mt-5 flex items-center justify-between">
          <div className="lg flex h-20 items-center gap-3 rounded-full px-2.5">
            <button type="button" data-focus={focus?.index === 0 || undefined} onClick={() => actions.togglePomodoro()} className={`${MAIN} w-[164px]`}>
              <Icon name={paused ? "play" : "pause"} className="text-[26px]" />
              {primaryLabel(pomodoro)}
            </button>
            <button
              type="button"
              data-press="tint"
              data-focus={focus?.index === 1 || undefined}
              onClick={() => actions.skipPhase()}
              className={`flex h-[60px] w-[112px] flex-none items-center justify-center gap-2 rounded-full text-[18px] font-semibold ${RING}`}
            >
              <Icon name="skip" className="text-[24px]" />
              {skipLabel(pomodoro)}
            </button>
          </div>
          {/* On its own, away from the thumb that pauses. */}
          <button type="button" data-focus={focus?.index === 2 || undefined} onClick={() => actions.askStop()} className={`lg lg-small h-14 w-[92px] rounded-full text-[18px] font-semibold ${RING}`}>
            <span>Stop</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Liquid's Pomodoro. Before a session its two lengths are two round lenses of glass, and during one
 * the time left is in a single, larger lens. The wallpaper and the glass itself come from
 * Backdrop.tsx and glass.css: nothing here may clip, transform or fade an element that holds glass.
 */
export function Pomodoro({ pomodoro, actions, focus }: ScreenProps) {
  const Layout = inSession(pomodoro) ? Session : Setup;
  return <Layout pomodoro={pomodoro} actions={actions} focus={focus} />;
}
