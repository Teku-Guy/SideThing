import { useEffect, useRef, useState, type ReactNode } from "react";
import { clockTime, dateLine, isNightAt, type WallClock } from "../data/clock";
import { turnedWords } from "../data/pomodoro";
import type { SampleData } from "../data/types";
import { degrees } from "../data/words";
import type { MascotState } from "../mascots/engine";
import type { MascotId } from "../mascots/families";
import { DRIFT_EVERY_MS, nextDrift, propsFor, type HomeProps, type PasserKind } from "../mascots/home";
import { Keepsake, Sky } from "../mascots/HomeArt";
import { Mascot } from "../mascots/Mascot";
import type { Cue } from "../mascots/reactions";
import { useLine } from "../mascots/useLine";
import { useTalkingMood } from "../mascots/useTalkingMood";
import { isFast, usePasserBy } from "./usePasserBy";

const SIZE = 230;
/** Where the buddy stands, from the left of the stage: in its room, and on the dimmed display. */
const ROOM_X = 225;
const DIM_X = 60;
/** Their mouths would be behind the laptop on a desk of the usual height. */
const LOW_MOUTHS: ReadonlySet<MascotId> = new Set<MascotId>(["cube", "drop"]);
/** Left alone this long with nothing to do, it sits down. */
const SIT_AFTER_MS = 25_000;

/** Whether it sits: after a while in which it could, counted again each time `stir` changes. */
function useSitting(can: boolean, stir: string): boolean {
  const [sitting, setSitting] = useState(false);
  useEffect(() => {
    setSitting(false);
    if (!can) return;
    const timer = setTimeout(() => setSitting(true), isFast() ? 4000 : SIT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [can, stir]);
  return can && sitting;
}

/** The window on the wall: a sun by day, a moon and two stars by night, and a shade for naps. */
function Window({ night, shade }: { night: boolean; shade: boolean }) {
  return (
    <div aria-hidden className="absolute top-[72px] left-10 h-[150px] w-[136px]">
      <div className="absolute inset-0 overflow-hidden rounded-[10px]">
        <Sky night={night} />
        {shade && (
          <div className="absolute inset-x-0 top-0 h-[62%] bg-room">
            <div className="size-full border-b-4 border-fg/35 bg-fg/20" />
          </div>
        )}
      </div>
      {/* The frame, its bars and the sill. */}
      <div className="absolute inset-0 rounded-[10px] border-4 border-fg/30" />
      <div className="absolute inset-y-1 left-1/2 w-[3px] -translate-x-1/2 bg-fg/30" />
      <div className="absolute inset-x-1 top-1/2 h-[3px] -translate-y-1/2 bg-fg/30" />
      <div className="absolute -inset-x-2 -bottom-2 h-2 rounded-full bg-fg/35" />
    </div>
  );
}

/** A pot plant on the floor under the window. */
function Plant() {
  return (
    <svg aria-hidden width="70" height="110" viewBox="0 0 70 110" className="absolute top-[292px] left-[72px]">
      <g fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-fg/35">
        <path d="M35 78V26M35 66Q22 58 17 44M35 58Q48 50 53 36" />
      </g>
      <g className="fill-fg/30">
        <path d="M35 30Q24 16 35 2Q46 16 35 30z" />
        <path d="M18 48Q2 44 2 28Q18 30 18 48z" />
        <path d="M52 40Q52 22 68 20Q69 36 52 40z" />
      </g>
      <path d="M16 76h38l-5 32H21z" className="fill-acc/60" />
    </svg>
  );
}

/**
 * A low desk with the back of an open laptop, in front of the buddy and below its face. The lid is wide enough to hide the little
 * keyboard some mascots are drawn with. `low` is for a mouth that sits low on its body.
 */
function Desk({ low }: { low: boolean }) {
  return (
    <svg aria-hidden width="270" height="84" viewBox="0 10 270 84" className={`absolute left-[205px] ${low ? "top-[372px]" : "top-[350px]"}`}>
      <rect x="83" y="11" width="104" height="39" rx="6" strokeWidth="2" className="fill-room stroke-fg/50" />
      <rect x="83" y="11" width="104" height="39" rx="6" className="fill-fg/15" />
      <circle cx="135" cy="30" r="5" className="fill-acc" />
      <rect x="74" y="48" width="122" height="5" rx="2.5" className="fill-fg/60" />
      {/* Drawn twice so it is solid: the see-through tint alone would show the buddy's feet. */}
      <path d="M22 60h10v26H22zM238 60h10v26h-10z" className="fill-room" />
      <path d="M22 60h10v26H22zM238 60h10v26h-10z" className="fill-fg/30" />
      {/* A drawer, which also hides what of the buddy reaches below the top: the lowest ray of the sun. */}
      <rect x="83" y="58" width="104" height="20" rx="4" className="fill-room" />
      <rect x="83" y="58" width="104" height="20" rx="4" className="fill-fg/25" />
      <path d="M125 71h20" fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-fg/50" />
      <rect y="52" width="270" height="12" rx="6" className="fill-room" />
      <rect y="52" width="270" height="12" rx="6" className="fill-fg/40" />
    </svg>
  );
}

/** A small speaker with two rings going out from its cone. */
function Speaker() {
  return (
    <div aria-hidden className="absolute top-[312px] left-[474px] h-[92px] w-[62px] rounded-[10px] border-2 border-fg/40 bg-fg/15">
      <i className="absolute top-2.5 left-1/2 size-3 -translate-x-1/2 rounded-full bg-fg/40" />
      <i className="absolute bottom-2.5 left-1/2 size-10 -translate-x-1/2 rounded-full border-4 border-fg/40 bg-acc" />
      <i data-ring="1" className="absolute -bottom-[10px] -left-[11px] size-20 rounded-full border-2 border-acc opacity-50" />
      <i data-ring="2" className="absolute -bottom-[25px] -left-[26px] size-[110px] rounded-full border-2 border-acc opacity-25" />
    </div>
  );
}

/** A floor lamp turned low. */
function Lamp() {
  return (
    <svg aria-hidden width="90" height="180" viewBox="0 0 90 180" className="absolute top-[226px] left-[462px] text-warn">
      <path d="M24 44L2 176h86L66 44z" fill="currentColor" opacity="0.1" />
      <path d="M45 40v134M27 176h36" fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-fg/40" />
      <path d="M28 4h34l14 40H14z" fill="currentColor" opacity="0.7" />
    </svg>
  );
}

const PASSERS: Record<PasserKind, ReactNode> = {
  plane: (
    <g className="text-fg">
      <path d="M2 14L42 4L20 30L17 20z" fill="currentColor" opacity="0.85" />
      <path d="M42 4L17 20L15 31L21 24z" fill="currentColor" opacity="0.5" />
    </g>
  ),
  leaf: (
    <g className="text-acc">
      <path d="M6 28Q6 6 38 6Q36 30 12 28z" fill="currentColor" />
      <path d="M4 33L26 15" fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-room" />
    </g>
  ),
  firefly: (
    <g className="text-warn" fill="currentColor">
      <circle cx="22" cy="18" r="15" opacity="0.2" />
      <circle cx="22" cy="18" r="9" opacity="0.35" />
      <circle cx="22" cy="18" r="4.5" />
    </g>
  ),
};

/** One card of the column at the right: what is going on, in words. */
function Card({ children }: { children: ReactNode }) {
  return <div className="rounded-look border border-line bg-surface px-4 py-3 leading-[1.3]">{children}</div>;
}

/** The one line the always-on display has room for: the most useful thing going on, or nothing. */
function lineFor({ heat, timer, laptop, speaker, asleep }: HomeProps): string | null {
  if (heat) return `GPU at ${degrees(heat.tempC)}`;
  if (timer) return `${timer.caption} · ${timer.left}${timer.unit && ` ${timer.unit}`}`;
  if (laptop) return `${laptop.engine} is writing`;
  if (speaker?.title) return [speaker.title, speaker.artist].filter(Boolean).join(" · ");
  if (asleep) return asleep;
  return null;
}

/**
 * The Buddy home: the buddy, large, in a small room of its own, over the whole stage. What
 * stands in the room comes from `propsFor`. Now and then something small goes by and the buddy
 * watches it. `now` is the time of day (`useNow`): with none known there is no clock, the cards take its
 * place, and the window shows day. Token classes only, so every look and
 * both modes draw it.
 *
 * `dim` is the always-on display: the room falls away to black, and only the buddy, the clock and
 * one line are left, at low strength. With no time known the line stands alone, larger. The app sets the stage to dark mode while it is up, because a
 * light mode's dark words and dark outlines would be lost on black. Nothing moves in it but the
 * clock's time: every few minutes all of it goes a little to one side, so nothing burns into the
 * screen.
 *
 * In its room a tap gets one of three answers by turns, there and then. With nothing to do for a
 * while the buddy sits down, until it is touched or something happens. `react` is what it does about
 * something that just happened (`useReaction`), and `calm` is for while a work phase runs (see Mascot).
 */
export function BuddyHome({
  kind,
  mood,
  data,
  still,
  dim = false,
  now,
  says: given,
  hop = false,
  lean,
  react,
  calm = false,
  onPet,
}: {
  kind: MascotId;
  mood: MascotState;
  data: Pick<SampleData, "media" | "pomodoro" | "stats" | "pcOn">;
  still: boolean;
  dim?: boolean;
  now?: WallClock;
  says?: string | null;
  hop?: boolean | number;
  lean?: "left" | "right";
  react?: Cue;
  calm?: boolean;
  onPet?: () => void;
}) {
  const time = clockTime(now);
  const night = isNightAt(now);
  const passer = usePasserBy(!still && !dim, night, ROOM_X + SIZE / 2);
  // The room goes by the real mood: the lamp stays low while a sleeper says something.
  const says = useLine(given, mood);
  // Nothing leaps about on the dimmed display: a changeover there is a line of words.
  const shown = useTalkingMood(dim && mood === "cheer" ? "idle" : mood, says);
  const [taps, setTaps] = useState(0);
  // The touch that opens the room gets its hop here: the small buddy that was touched is gone by then.
  const opened = useRef(!dim && !still);
  useEffect(() => {
    if (opened.current) setTaps((count) => count || 1);
  }, []);
  const watch = shown === "nap" ? undefined : passer?.watch;
  const sitting = useSitting(shown === "idle" && !dim && !still && !says, [taps, hop, react?.count, lean].join());
  const [drift, setDrift] = useState({ x: 0, y: 0 });
  const drifting = dim && !still;
  useEffect(() => {
    if (!drifting) return;
    const timer = setInterval(() => setDrift((from) => nextDrift(from, Math.random)), isFast() ? 3000 : DRIFT_EVERY_MS);
    return () => {
      clearInterval(timer);
      setDrift({ x: 0, y: 0 });
    };
  }, [drifting]);
  const props = propsFor(mood, data);
  const { laptop, speaker, timer, heat, lamp, asleep } = props;

  // The touch that wakes the always-on display must do nothing else. The app stops its
  // pointerdown, but the click that follows still arrives, so a click counts only when its
  // pointerdown was seen here too. A click made without a pointer has a detail of 0.
  const pressed = useRef(false);
  const onClick = (detail: number) => {
    const meant = detail === 0 || pressed.current;
    pressed.current = false;
    if (!meant) return;
    setTaps((count) => count + 1);
    onPet?.();
  };

  // Below the clock's row.
  const goingBy = passer && (
    <div aria-hidden data-passer={passer.from} className="absolute top-[56px] -left-[62px]">
      {/* Drawn facing right. */}
      <svg width="44" height="36" viewBox="0 0 44 36" className={passer.from === "right" ? "-scale-x-100" : ""}>
        {PASSERS[passer.kind]}
      </svg>
    </div>
  );
  const buddy = (
    <div data-buddy data-lean={dim ? undefined : lean} data-watch={watch} data-sit={sitting || undefined} className={`absolute ${dim ? "top-[125px] opacity-55" : "top-[184px]"}`} style={{ left: dim ? DIM_X : ROOM_X, width: SIZE, height: SIZE }}>
      <button type="button" aria-label="Pet the buddy" onPointerDown={() => (pressed.current = true)} onClick={(event) => onClick(event.detail)} className="flex size-full">
        <Mascot kind={kind} state={shown} size={SIZE} still={still || dim} antics={!says && !sitting && !watch} calm={calm} hop={hop} taps={taps} react={react} gaze={lean ?? watch} />
      </button>
    </div>
  );

  if (dim) {
    // A changeover comes first and brighter, because nothing else tells of it here. What the buddy says takes
    // the place of the line: a bubble would be the brightest thing here.
    const turned = turnedWords(data.pomodoro)?.line;
    const line = turned ?? says ?? lineFor(props);
    return (
      <section data-home aria-label="Always-on display" className="absolute inset-0 z-30 overflow-hidden bg-black text-fg">
        <div data-burn-in className="absolute inset-0" style={{ transform: `translate(${drift.x}px, ${drift.y}px)` }}>
          {buddy}
          <div className="absolute top-1/2 left-[330px] w-[440px] -translate-y-1/2">
            {time && dateLine(now) && <div data-date className="text-[16px] font-bold tracking-[1.6px] whitespace-nowrap uppercase text-fg/50">{dateLine(now)}</div>}
            {time && <div data-clock className="text-[92px] leading-[1.05] font-light tracking-[-4px] whitespace-nowrap tabular-nums text-fg/60">{time}</div>}
            {line && (
              // Without a clock the line is all there is to read, so it is set larger and may take two lines.
              <div role={turned || says ? "status" : undefined} className={`font-medium tabular-nums ${time ? "mt-1 truncate" : "line-clamp-2 leading-[1.2] break-words"} ${turned ? `${time ? "text-[26px]" : "text-[34px]"} text-fg/90` : `${time ? "text-[20px] text-fg/50" : "text-[30px] text-fg/60"}`}`}>
                {line}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section data-home aria-label="Buddy home" className="absolute inset-0 z-30 overflow-hidden bg-room text-fg">
      {/* The wall, the floor and a rug. */}
      <div aria-hidden className="absolute inset-0 bg-acc/5" />
      <div aria-hidden className="absolute inset-x-0 top-[386px] bottom-0 border-t-2 border-fg/20 bg-fg/6" />
      <div aria-hidden className="absolute top-[384px] left-[190px] h-[42px] w-[300px] rounded-[50%] bg-acc/20" />
      <Window night={night} shade={lamp} />
      <Plant />
      <Keepsake />
      {speaker && <Speaker />}
      {lamp && <Lamp />}

      {goingBy}

      {buddy}
      {laptop && <Desk low={LOW_MOUTHS.has(kind)} />}

      {says && (
        <div role="status" className="absolute bottom-[300px] left-[340px] z-10 w-max max-w-[300px] -translate-x-1/2">
          <i aria-hidden className="absolute -bottom-1.5 left-1/2 size-4 -translate-x-1/2 rotate-45 bg-fg" />
          <div className="relative truncate rounded-look bg-fg px-[18px] py-2.5 text-[18px] font-bold text-room">{says}</div>
        </div>
      )}

      {time && <div data-clock className="absolute top-6 right-8 text-[18px] font-semibold tabular-nums text-fg/70">{time}</div>}
      {/* With no clock above them the cards begin where it would be. */}
      <div className={`absolute ${time ? "top-[72px]" : "top-6"} right-8 grid w-[264px] grid-cols-[minmax(0,1fr)] gap-3`}>
        {asleep && (
          <Card>
            <b className="block truncate text-[17px]">{asleep}</b>
          </Card>
        )}
        {laptop && (
          <Card>
            {/* A long name is cut short before the speed is. */}
            <span className="flex text-[15px] whitespace-pre tabular-nums">
              <b className="truncate">{laptop.engine}</b>
              <span className="flex-none font-medium">{` is writing · ${laptop.rate} tok/s`}</span>
            </span>
          </Card>
        )}
        {speaker?.title && (
          <Card>
            <b className="block truncate text-[17px]">{speaker.title}</b>
            <span className="block truncate text-[15px] font-medium text-fg/70">{speaker.artist}</span>
          </Card>
        )}
        {heat && (
          <Card>
            <span className="flex items-center gap-3 text-warn">
              <svg aria-hidden width="16" height="36" viewBox="0 0 16 36" className="flex-none">
                <path d="M4.5 21V5.5a3.5 3.5 0 0 1 7 0V21a7 7 0 1 1-7 0z" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M8 27V9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                <circle cx="8" cy="27" r="4" fill="currentColor" />
              </svg>
              <b className="text-[24px] tabular-nums">{degrees(heat.tempC)}</b>
            </span>
          </Card>
        )}
        {timer && (
          <Card>
            <span className="block text-[15px] font-medium text-fg/70">{timer.caption}</span>
            <b className="block text-[34px] leading-[1.15] tabular-nums">
              {timer.left}
              {timer.unit && <span className="ml-1.5 text-[18px]">{timer.unit}</span>}
            </b>
            <span className="mt-2 mb-1 block h-1.5 overflow-hidden rounded-full bg-fg/15">
              <span className={`block h-full bg-acc ${timer.phase === "break" ? "break-dashes" : "rounded-full"}`} style={{ width: `${timer.share * 100}%` }} />
            </span>
          </Card>
        )}
      </div>

      <div className="absolute inset-x-0 bottom-3 text-center text-[14px] font-medium text-fg/70">Press the dial or Back to return</div>
    </section>
  );
}
