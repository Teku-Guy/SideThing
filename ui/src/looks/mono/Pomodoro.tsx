import { awayLine, timerHint } from "../../components/lines";
import { ProgressBar } from "../../components/ProgressBar";
import { bigTime, inSession, lengthStops, nextLine, presetStops, primaryLabel, roundLine, sessionName, setupLine, skipLabel, spentShare, statusLine, type LengthStop, type PresetStop } from "../../data/pomodoro";
import type { PomodoroTimer } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";
import type { ScreenProps } from "../registry";

/** A word that is a button: no fill, and a ring round it while the dial is on it. */
const WORD = "h-16 rounded-full -outline-offset-2 outline-acc [--st-rad:9999px] active:text-fg data-focus:text-fg data-focus:outline-2";

/** A length in words, "2 h 55 min", with its figures large and its units small. */
function Length({ value }: { value: string }) {
  return value.split(" ").map((word, index) => (
    <span key={index} className={/^[a-z]/.test(word) ? "text-[22px] font-medium tracking-normal" : undefined}>
      {index > 0 && <span className="text-[22px] tracking-normal"> </span>}
      {word}
    </span>
  ));
}

/** Minus or plus, outside the brackets of the length that is open. */
function StepButton({ stop, more, actions }: { stop: LengthStop; more: boolean; actions: Actions }) {
  return (
    <button
      type="button"
      aria-label={more ? "Longer" : "Shorter"}
      disabled={more ? !stop.canMore : !stop.canLess}
      data-press="tint"
      onClick={() => actions.adjustLength(stop.which, more ? stop.step : -stop.step)}
      className={`grid h-[104px] w-14 place-items-center self-end text-[48px] leading-none font-light text-fg disabled:text-fg/30 ${more ? "col-start-3" : "col-start-1"}`}
    >
      {more ? "+" : "−"}
    </button>
  );
}

/**
 * One of the two lengths. Quiet brackets say that it can be set. The dial on it closes them to a
 * frame, and open they stand bright with the minus and the plus outside. Their places are always
 * kept, so nothing moves. `quiet` is for the length that waits while the other one is open.
 */
function Stop({ stop, quiet, actions }: { stop: LengthStop; quiet: boolean; actions: Actions }) {
  const lit = stop.focused && !stop.open;
  const bracket = `absolute inset-y-0 w-4 border-y-2 ${stop.open ? "border-acc" : "border-fg/30"}`;
  return (
    <div className="grid h-[148px] grid-cols-[56px_1fr_56px]">
      {stop.open && <StepButton stop={stop} more={false} actions={actions} />}
      <button
        type="button"
        aria-label={stop.label}
        data-focus={stop.focused || undefined}
        data-press="tint"
        onClick={() => actions.openLength(stop.which)}
        className={`col-start-2 row-start-1 flex flex-col justify-between ${quiet ? "text-sub" : "text-fg"}`}
      >
        <span className={`w-full text-center text-[24px] leading-8 font-semibold ${stop.open || lit ? "" : "text-sub"}`}>{stop.name}</span>
        <span className="relative grid h-[104px] w-full place-items-center">
          {lit ? (
            <span aria-hidden="true" className="absolute inset-0 border-2 border-acc" />
          ) : (
            <>
              <span aria-hidden="true" className={`${bracket} left-0 border-l-2`} />
              <span aria-hidden="true" className={`${bracket} right-0 border-r-2`} />
            </>
          )}
          <span className="text-[92px] leading-none font-extralight tracking-[-3px] whitespace-nowrap tabular-nums">
            <Length value={stop.value} />
          </span>
        </span>
      </button>
      {stop.open && <StepButton stop={stop} more actions={actions} />}
    </div>
  );
}

/**
 * A preset: its name and its two lengths as one line of words. The one whose lengths are set is
 * white and underlined, the others grey. The dial on it draws the ring of the other words round it.
 * The line's place is always kept and the weights never change, so nothing moves. `quiet` is for
 * while a length is open.
 */
function Preset({ stop, quiet, actions }: { stop: PresetStop; quiet: boolean; actions: Actions }) {
  const figures = quiet ? "text-sub" : stop.active ? "text-fg" : "text-soft group-data-focus:text-fg";
  const line = !stop.active ? "border-transparent" : quiet ? "border-fg/30" : "border-acc";
  return (
    <button
      type="button"
      aria-label={stop.spoken}
      aria-pressed={stop.active}
      data-focus={stop.focused || undefined}
      data-press="tint"
      onClick={() => actions.usePreset(stop.id)}
      className="group grid h-14 place-items-center rounded-full -outline-offset-2 outline-acc [--st-rad:9999px] data-focus:outline-2"
    >
      <span className="relative flex items-baseline gap-2.5 whitespace-nowrap">
        <span className={`text-[16px] font-medium ${stop.active && !quiet ? "text-soft" : "text-sub"}`}>{stop.name}</span>
        <span className={`text-[22px] font-medium tabular-nums ${figures}`}>{stop.label}</span>
        <span aria-hidden="true" className={`absolute inset-x-0 -bottom-1.5 border-b-2 ${line}`} />
      </span>
    </button>
  );
}

/** Before a session: the presets, the two lengths, what they do, and Start. */
function Setup({ pomodoro, focus, actions }: { pomodoro: PomodoroTimer; focus?: Focus; actions: Actions }) {
  const stops = lengthStops(pomodoro, focus);
  const opened = stops.some((stop) => stop.open);
  return (
    <>
      <div role="group" aria-label="Presets" className="-mx-4 mt-8 grid grid-cols-3 gap-2">
        {presetStops(pomodoro, focus).map((stop) => (
          <Preset key={stop.id} stop={stop} quiet={opened} actions={actions} />
        ))}
      </div>
      <div className="my-auto">
        <div className="-mx-8 grid grid-cols-2 gap-4">
          {stops.map((stop) => (
            <Stop key={stop.which} stop={stop} quiet={opened && !stop.open} actions={actions} />
          ))}
        </div>
        <div className="mt-4 text-center text-[20px] font-medium text-sub">{setupLine(pomodoro)}</div>
      </div>
      <div className="flex justify-center">
        <button
          type="button"
          data-press="tint"
          data-focus={focus?.index === stops.length || undefined}
          onClick={() => actions.startSession()}
          className={`${WORD} w-[200px] text-[30px] font-bold text-fg`}
        >
          {primaryLabel(pomodoro)}
        </button>
      </div>
    </>
  );
}

/** The time left, with a small "h" beside it when it is in hours. */
function Time({ pomodoro, className }: { pomodoro: PomodoroTimer; className: string }) {
  const { text, unit, spoken } = bigTime(pomodoro.leftSec);
  return (
    <span role="timer" aria-label={spoken} className={`leading-none font-extralight tabular-nums ${pomodoro.state === "paused" ? "text-sub" : ""} ${className}`}>
      {text}
      {unit && <span className="ml-3 text-[48px] tracking-normal text-sub">{unit}</span>}
    </span>
  );
}

/**
 * During a session. In work the time fills the screen over a solid line. A break is quieter: the
 * word and the time share one line of a smaller size, over a dashed line.
 */
function Session({ pomodoro, focus, actions }: { pomodoro: PomodoroTimer; focus?: Focus; actions: Actions }) {
  const paused = pomodoro.state === "paused";
  const rest = pomodoro.phase === "break";
  const name = sessionName(pomodoro);
  const round = <span className="text-[22px] leading-8 font-medium text-sub">{roundLine(pomodoro)}</span>;
  const controls = [
    { name: primaryLabel(pomodoro), look: "w-40 text-[26px] font-bold text-fg", onPress: () => actions.togglePomodoro() },
    { name: skipLabel(pomodoro), look: "w-28 text-[20px] font-medium text-soft", onPress: () => actions.skipPhase() },
    // Apart from the other two and quieter, so that nobody hits it by accident.
    { name: "Stop", look: "ml-12 w-28 text-[20px] font-medium text-sub", onPress: () => actions.askStop() },
  ];
  return (
    <>
      <div className="my-auto">
        <div className="flex h-[204px] flex-col justify-between">
          {rest ? (
            <>
              <div className="flex h-8 items-center justify-end">{round}</div>
              <div className="flex items-baseline justify-between pb-3">
                <span className={`text-[112px] leading-none font-extralight tracking-[-4px] ${paused ? "text-sub" : "text-soft"}`}>{name}</span>
                <Time pomodoro={pomodoro} className="text-[112px] tracking-[-3px]" />
              </div>
            </>
          ) : (
            <>
              <div className="flex h-8 items-center justify-between">
                <span className={`text-[30px] leading-8 font-semibold ${paused ? "text-sub" : ""}`}>{name}</span>
                {round}
              </div>
              <div className="text-center">
                <Time pomodoro={pomodoro} className="text-[184px] tracking-[-4px]" />
              </div>
            </>
          )}
        </div>
        <div className={`mt-2 ${paused ? "opacity-50" : ""}`}>
          <ProgressBar value={spentShare(pomodoro)} label={name} className={rest ? "break-dashes" : ""} />
        </div>
        <div className="mt-3 flex h-7 items-baseline justify-between text-[20px] font-medium text-sub">
          <span className={paused ? "font-bold text-fg" : ""}>{statusLine(pomodoro)}</span>
          <span>{nextLine(pomodoro)}</span>
        </div>
      </div>
      <div className="flex justify-center">
        {controls.map((control, index) => (
          <button key={index} type="button" data-press="tint" data-focus={focus?.index === index || undefined} onClick={control.onPress} className={`${WORD} ${control.look}`}>
            {control.name}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * Mono's Pomodoro screen: figures, words and lines. Before a session the two lengths in brackets and
 * Start, during one the time left. No fills, no panels, no cover art.
 */
export function Pomodoro({ pomodoro, stats, actions, focus, pcOn, link, linkReason }: ScreenProps) {
  const away = awayLine({ pcOn, link, linkReason }, stats.pc);
  const Layout = inSession(pomodoro) ? Session : Setup;
  return (
    // The buddy stands in the bottom right corner, beside the controls and under every word.
    <div data-buddy-spot data-buddy-at="bottom-right" className="relative flex h-full flex-col px-12 pb-2">
      {/* The timer runs on without the PC, so this is a quiet line and moves nothing. */}
      {away && <div className="absolute inset-x-12 top-1 truncate text-center text-[14px] text-sub">{away}</div>}
      <Layout pomodoro={pomodoro} focus={focus} actions={actions} />
      <div className="mt-1 h-6 text-center text-[16px] leading-6 font-medium text-control">{timerHint(focus, pomodoro)}</div>
    </div>
  );
}
