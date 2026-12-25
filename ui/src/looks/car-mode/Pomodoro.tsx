import { Icon } from "../../components/Icon";
import { timerHint } from "../../components/lines";
import { bigTime, inSession, lengthStops, nextLine, presetStops, primaryLabel, roundLine, sessionName, setupLine, skipLabel, spentShare, statusLine, type LengthStop } from "../../data/pomodoro";
import type { ScreenProps } from "../registry";

/** The dial's highlight is in the text colour, so it shows on the green button as well. */
const LIT = "outline-offset-3 outline-fg data-focus:outline-4";
const PILL = `inline-flex flex-none items-center justify-center gap-3 rounded-full border-2 font-bold active:bg-fg active:text-bk ${LIT}`;
const MAIN = `${PILL} border-acc bg-acc text-ink`;
const STEP =
  "grid size-20 place-items-center rounded-full border-2 border-acc pb-1.5 text-[50px] leading-none font-bold text-acc active:bg-fg active:text-bk disabled:opacity-30";
/** A preset: a quiet pill, its figures large over its name. All three are one width. */
const CHIP = `flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full border-2 whitespace-nowrap ${LIT}`;

/**
 * Car Mode's Pomodoro screen. Before a session: three presets in one line, then two rows of very
 * large type, Work and Break, over a large Start. During one: the phase, one enormous time, a thick bar and three controls.
 */
export function Pomodoro(props: ScreenProps) {
  return inSession(props.pomodoro) ? <Session {...props} /> : <Setup {...props} />;
}

function Setup({ pomodoro, actions, focus }: ScreenProps) {
  return (
    <div className="flex h-full flex-col px-9 pt-2">
      {/* The preset whose lengths are set is the solid one: told by its fill, not by a colour. */}
      <div role="group" aria-label="Presets" className="mb-3 flex h-16 flex-none gap-3">
        {presetStops(pomodoro, focus).map((stop) => (
          <button
            key={stop.id}
            type="button"
            aria-label={stop.spoken}
            aria-pressed={stop.active}
            data-focus={stop.focused || undefined}
            onClick={() => actions.usePreset(stop.id)}
            className={`${CHIP} ${stop.active ? "border-fg bg-fg text-bk active:border-control active:bg-control active:text-fg" : "border-control active:bg-fg active:text-bk"}`}
          >
            <span className="text-[30px] leading-none font-extrabold tabular-nums">{stop.label}</span>
            <span className={`text-[16px] leading-none font-bold ${stop.active ? "" : "text-sub"}`}>{stop.name}</span>
          </button>
        ))}
      </div>
      {lengthStops(pomodoro, focus).map((stop) => (
        <LengthRow key={stop.which} stop={stop} actions={actions} />
      ))}
      <div data-buddy-spot data-buddy-at="bottom-right" className="mt-0.5 flex h-[88px] flex-none items-center">
        <button type="button" onClick={() => actions.startSession()} data-focus={focus?.index === 2 || undefined} className={`${MAIN} h-[88px] w-[320px] text-[36px]`}>
          <Icon name="play" /> {primaryLabel(pomodoro)}
        </button>
        {/* Ends well before the right edge: the buddy's place. */}
        <div className="ml-7 w-[290px]">
          <div className="text-[22px] leading-[30px] font-bold">{setupLine(pomodoro)}</div>
          <div className="h-[26px] truncate text-[20px] leading-[26px] font-medium text-sub">{timerHint(focus, pomodoro)}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * One length: its name on the left, its value flush right, so that a new digit moves nothing. The
 * minus and the plus have a place kept free between the two. Highlighted is a ring in the text
 * colour; open, when the dial changes it, turns the ring and the value green.
 */
function LengthRow({ stop, actions }: { stop: LengthStop } & Pick<ScreenProps, "actions">) {
  const { which, open, step } = stop;
  return (
    <div className="relative mb-2.5 h-24 flex-none">
      <button
        type="button"
        aria-label={stop.label}
        aria-expanded={open}
        onClick={() => actions.openLength(which)}
        data-focus={stop.focused || undefined}
        className={`flex size-full items-center justify-between rounded-look bg-chip px-6 active:bg-control ${open ? "outline-4 outline-acc" : "outline-fg data-focus:outline-4"}`}
      >
        <span className="text-[44px] leading-none font-bold">{stop.name}</span>
        <span className={`text-[80px] leading-none font-extrabold tracking-[-2px] whitespace-nowrap tabular-nums ${open ? "text-acc" : ""}`}>
          {/* The figures large and their units small: "1 h 30 min" is one value of two pairs. */}
          {stop.value.split(" ").map((part, index) => (
            <span key={index} className={/^[a-z]/.test(part) ? "text-[32px] tracking-normal" : ""}>
              {index > 0 && <span className="text-[32px]"> </span>}
              {part}
            </span>
          ))}
        </span>
      </button>
      {open && (
        <div className="absolute top-2 left-[172px] flex gap-4">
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

/**
 * Work and break swap their colours: at work the word is green and the time is not, in a break the
 * time is green, in a lighter weight, and the bar is dashed. Paused, the time fades, all but Resume loses its
 * green, and "Paused" stands on a solid pill.
 */
function Session({ pomodoro, actions, focus }: ScreenProps) {
  const paused = pomodoro.state === "paused";
  const onBreak = pomodoro.phase === "break";
  const time = bigTime(pomodoro.leftSec);
  // The colon is its own piece, so that it alone can tick.
  const [high, low] = time.text.split(":");
  const share = Math.round(spentShare(pomodoro) * 1000) / 10;
  return (
    <div className="flex h-full flex-col px-9 pt-3">
      <div className="flex h-12 flex-none items-baseline whitespace-nowrap">
        <span className={`text-[44px] leading-[48px] font-extrabold ${paused || onBreak ? "" : "text-acc"}`}>{sessionName(pomodoro)}</span>
        <span className="ml-4 text-[28px] font-bold text-sub">{roundLine(pomodoro)}</span>
        <span className="ml-auto text-[24px] font-bold text-acc">{timerHint(focus, pomodoro)}</span>
      </div>
      <div
        role="timer"
        aria-label={time.spoken}
        className={`mt-1.5 -ml-[10px] flex h-[176px] flex-none items-center text-[224px] leading-none tracking-[-4px] whitespace-nowrap tabular-nums ${
          onBreak ? "font-medium" : "font-extrabold"
        } ${paused ? "text-fg/50" : onBreak ? "text-acc" : ""}`}
      >
        <span>
          {high}
          <span data-tick={pomodoro.state === "running" || undefined}>:</span>
          {low}
          {time.unit && <span className="ml-2 text-[64px] tracking-normal text-sub">{time.unit}</span>}
        </span>
      </div>
      {/* The buddy waits on the end of the bar, right of the time, and the fill comes towards it. */}
      <div
        data-buddy-spot
        data-buddy-at="above"
        data-buddy-shift={1}
        role="progressbar"
        aria-label={sessionName(pomodoro)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share)}
        className="mt-2 h-3.5 flex-none overflow-hidden rounded-full bg-track"
      >
        <div className={`h-full ${paused ? "bg-sub" : "bg-acc"} ${onBreak ? "break-dashes" : "rounded-full"}`} style={{ width: `${share}%` }} />
      </div>
      <div className="mt-2.5 flex h-8 flex-none items-center justify-between text-[24px] leading-8 whitespace-nowrap tabular-nums">
        <span className={`font-bold ${paused ? "rounded-full bg-fg px-4 text-bk" : ""}`}>{statusLine(pomodoro)}</span>
        <span className="font-medium text-sub">{nextLine(pomodoro)}</span>
      </div>
      <div className="mt-[18px] flex flex-none items-center gap-4 text-[26px]">
        <button type="button" onClick={() => actions.togglePomodoro()} data-focus={focus?.index === 0 || undefined} className={`${MAIN} h-20 w-[260px]`}>
          <Icon name={paused ? "play" : "pause"} /> {primaryLabel(pomodoro)}
        </button>
        <button type="button" onClick={() => actions.skipPhase()} data-focus={focus?.index === 1 || undefined} className={`${PILL} h-20 w-[180px] border-control`}>
          <Icon name="skip" /> {skipLabel(pomodoro)}
        </button>
        {/* Alone at the far end, smaller and quieter, so that no hand meets it by mistake. */}
        <button type="button" onClick={() => actions.askStop()} data-focus={focus?.index === 2 || undefined} className={`${PILL} ml-auto h-16 w-[128px] border-control text-[22px] text-sub`}>
          Stop
        </button>
      </div>
    </div>
  );
}
