import { Icon } from "../../components/Icon";
import { timerHint } from "../../components/lines";
import { ProgressBar } from "../../components/ProgressBar";
import { bigTime, inSession, lengthStops, nextLine, presetStops, primaryLabel, roundLine, sessionName, setupLine, skipLabel, spentShare, statusLine, timerCaption, type LengthStop, type PresetStop } from "../../data/pomodoro";
import type { ScreenProps } from "../registry";

/** The dial's ring stands clear of what it is on, so it shows round the accent's own fill too. */
const RING = "outline-offset-3 outline-acc data-focus:outline-4";
const PILL = `flex items-center justify-center gap-2.5 rounded-full font-bold whitespace-nowrap ${RING}`;
const MAIN = `${PILL} bg-acc text-ink active:bg-acc/70`;
const FROSTED = "border border-frost-line bg-frost backdrop-blur-[20px]";

/**
 * Canvas's Pomodoro screen, painted straight onto the picture. Before a session: what will happen in
 * big words on the sky, three presets as small frosted pills, the two lengths as frosted panels on
 * the hills, and Start. During one: the
 * phase, the time left, its bar, and the controls. The picture says the phase as well: work is a
 * night with a high moon, a break is a dawn (tokens.css, by `data-canvas-scene`).
 */
export function Pomodoro(props: ScreenProps) {
  return inSession(props.pomodoro) ? <Session {...props} /> : <Setup {...props} />;
}

function Setup({ pomodoro, actions, focus }: ScreenProps) {
  const [work, rest] = lengthStops(pomodoro, focus);
  return (
    <div className="flex h-full flex-col justify-end px-8 pb-5 leading-[normal]">
      <div className="mb-3">
        <div className="text-[30px] leading-[1.2] font-extrabold tracking-[-0.4px] whitespace-nowrap text-shadow-title tabular-nums">{timerCaption(pomodoro)}</div>
        <div className="mt-1 text-[18px] leading-6 font-semibold text-sub">{setupLine(pomodoro)}</div>
      </div>
      {/* The presets stop short of the right edge: the buddy stands there, on the far end of the panels. */}
      <div role="group" aria-label="Presets" className="flex gap-3">
        {presetStops(pomodoro, focus).map((stop) => (
          <Preset key={stop.id} stop={stop} actions={actions} />
        ))}
      </div>
      {/* The buddy stands over the far end of the panels, clear of the words, of the presets and of the moon. The space above them keeps it off the dial's ring. */}
      <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.95} className="flex gap-4 pt-3">
        <Length stop={work} actions={actions} />
        <Length stop={rest} actions={actions} />
      </div>
      <div className="mt-4 flex h-[72px] items-center justify-between">
        <div className="text-[18px] font-semibold text-sub">{timerHint(focus, pomodoro)}</div>
        <button type="button" onClick={() => actions.startSession()} data-focus={focus?.index === 2 || undefined} className={`${MAIN} h-[72px] w-[360px] text-[24px]`}>
          <Icon name="play" />
          {primaryLabel(pomodoro)}
        </button>
      </div>
    </div>
  );
}

/**
 * One of the three presets: a frosted pill, quieter than a length and than Start. The one whose
 * lengths the timer has is brighter, has the accent's edge, and its disc is filled with a check.
 * Every pill is as wide as the others and keeps the disc's place, so nothing moves when it changes.
 */
function Preset({ stop, actions }: { stop: PresetStop; actions: ScreenProps["actions"] }) {
  return (
    <button
      type="button"
      aria-label={stop.spoken}
      aria-pressed={stop.active}
      data-focus={stop.focused || undefined}
      onClick={() => actions.usePreset(stop.id)}
      className={`flex h-13 w-[208px] items-center gap-2 rounded-full border-2 px-3 whitespace-nowrap backdrop-blur-[20px] active:bg-fg/35 ${RING} ${
        stop.active ? "border-acc bg-(--st-frost-open)" : "border-frost-line bg-frost"
      }`}
    >
      <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[14px] ${stop.active ? "bg-acc text-ink" : "border-2 border-faint"}`}>
        {stop.active && <Icon name="check" />}
      </span>
      <span className="text-[20px] leading-6 font-bold tabular-nums">{stop.label}</span>
      <span className="text-[15px] leading-6 font-semibold text-sub">{stop.name}</span>
    </button>
  );
}

/**
 * One of the two lengths. A tap or a press opens it: the panel brightens, its ring closes round it,
 * and a minus and a plus appear in the room that is always kept for them.
 */
function Length({ stop, actions }: { stop: LengthStop; actions: ScreenProps["actions"] }) {
  const step =
    "absolute top-1/2 -mt-8 grid size-16 place-items-center rounded-full bg-acc text-[40px] leading-none font-semibold text-ink active:bg-acc/70 disabled:opacity-35";
  return (
    <div className="relative h-[116px] flex-1">
      <button
        type="button"
        aria-label={stop.label}
        aria-expanded={stop.open}
        onClick={() => actions.openLength(stop.which)}
        data-focus={stop.focused || undefined}
        className={`size-full rounded-look border backdrop-blur-[20px] ${
          stop.open ? "border-acc bg-(--st-frost-open) outline-acc outline-4 -outline-offset-1" : `border-frost-line bg-frost active:bg-(--st-frost-open) ${RING}`
        }`}
      >
        <span className="block text-[18px] leading-6 font-bold">{stop.name}</span>
        <span className="mt-0.5 block text-[54px] leading-[64px] font-extrabold tracking-[-1px] whitespace-nowrap tabular-nums">
          <Figures text={stop.value} />
        </span>
      </button>
      {stop.open && (
        <>
          <button type="button" aria-label="Shorter" disabled={!stop.canLess} onClick={() => actions.adjustLength(stop.which, -stop.step)} className={`${step} left-4`}>
            −
          </button>
          <button type="button" aria-label="Longer" disabled={!stop.canMore} onClick={() => actions.adjustLength(stop.which, stop.step)} className={`${step} right-4`}>
            +
          </button>
        </>
      )}
    </div>
  );
}

/** "2 h 55 min" with its figures large and its units small, so that every length fits at one size. */
function Figures({ text }: { text: string }) {
  // A unit is a word in small letters. "Off" and the "No" of "No limit" are set as figures are.
  return text.split(/((?<![A-Za-z])[a-z]+)/).map((part, at) =>
    at % 2 ? (
      <span key={at} className="text-[22px] font-bold tracking-normal">
        {part}
      </span>
    ) : (
      // Half of each space round a unit is enough at this size.
      <span key={at} className="[word-spacing:-0.1em]">
        {part}
      </span>
    ),
  );
}

function Session({ pomodoro, actions, focus }: ScreenProps) {
  const time = bigTime(pomodoro.leftSec);
  const paused = pomodoro.state === "paused";
  const spent = spentShare(pomodoro);
  return (
    <div data-canvas-scene={pomodoro.phase} data-canvas-paused={paused || undefined} className="flex h-full flex-col justify-end px-8 pb-4 leading-[normal]">
      <div className="flex items-end justify-between">
        <div>
          <div className="flex h-[52px] items-center gap-4 whitespace-nowrap">
            <div className="text-[46px] leading-none font-extrabold tracking-[-1px] text-shadow-title">{sessionName(pomodoro)}</div>
            <div className="text-[18px] leading-[23px] font-semibold tabular-nums">
              <div className="text-sub">{roundLine(pomodoro)}</div>
              <div className="font-bold">{statusLine(pomodoro)}</div>
            </div>
          </div>
          <div
            role="timer"
            aria-label={time.spoken}
            className={`-ml-[5px] w-fit text-[144px] leading-[1.02] font-extrabold tracking-normal whitespace-nowrap text-shadow-num tabular-nums ${paused ? "text-fg/55" : ""}`}
          >
            {time.text}
            {time.unit && <span className="ml-2 text-[56px] tracking-normal">{time.unit}</span>}
          </div>
        </div>
        {/* The buddy walks along the top of the controls as the phase goes by. The space above them keeps it off the dial's ring. */}
        <div data-buddy-spot data-buddy-at="above" data-buddy-shift={spent} className="w-[290px] pt-3 pb-4">
          <button type="button" onClick={() => actions.togglePomodoro()} data-focus={focus?.index === 0 || undefined} className={`${MAIN} h-[68px] w-full text-[22px]`}>
            <Icon name={paused ? "play" : "pause"} />
            {primaryLabel(pomodoro)}
          </button>
          <div className="mt-3.5 flex gap-3.5">
            <button type="button" onClick={() => actions.skipPhase()} data-focus={focus?.index === 1 || undefined} className={`${PILL} ${FROSTED} h-14 flex-1 text-[18px] active:bg-fg/35`}>
              <Icon name="skip" className="text-[22px]" />
              {skipLabel(pomodoro)}
            </button>
            {/* Quieter than the others: an outline with nothing in it. */}
            <button type="button" onClick={() => actions.askStop()} data-focus={focus?.index === 2 || undefined} className={`${PILL} h-14 flex-1 border border-fg/35 text-[18px] active:bg-fg/35`}>
              <Icon name="stop" className="text-[22px]" />
              Stop
            </button>
          </div>
        </div>
      </div>
      <div className="mt-2">
        <ProgressBar
          value={spent}
          label={`${sessionName(pomodoro)} progress`}
          className={`h-2 rounded-full ${pomodoro.phase === "break" ? "[&>div]:break-dashes" : ""} ${paused ? "[&>div]:opacity-55" : ""}`}
        />
        <div className="mt-2.5 flex h-6 items-center justify-between text-[18px] font-semibold whitespace-nowrap tabular-nums">
          <div>{timerHint(focus, pomodoro)}</div>
          <div className="text-sub">{nextLine(pomodoro)}</div>
        </div>
      </div>
    </div>
  );
}
