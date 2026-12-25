import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ErrorBoundary } from "../components/ErrorBoundary";
import type { WallClock } from "../data/clock";
import { CONNECTING, NO_TILES, NOTHING_PLAYING, pcName } from "../data/words";
import { LOOK_PARTS, type ScreenProps } from "../looks/registry";
import { buddyFor } from "../mascots/buddy";
import { Mascot } from "../mascots/Mascot";
import { Empty } from "../moments/Empty";
import { PcOff } from "../moments/PcOff";
import type { ScreenId, Settings } from "../settings";
import type { Layers } from "./layers";

/** What hides the screen fades in over it, in 0.2 s at most (styles/motion.css). Only then is it let go. */
const COVERED_MS = 250;

/** What there is to draw, or null once something has covered it for long enough. */
function useUncovered(kind: Layers["body"]): Layers["body"] {
  const [last, setLast] = useState(kind);
  useEffect(() => {
    if (kind) return setLast(kind);
    const timer = setTimeout(() => setLast(null), COVERED_MS);
    return () => clearTimeout(timer);
  }, [kind]);
  return kind ?? last;
}

/** The same data, whether or not it is the same object: every tick makes all of it anew. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const [was, now] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(was);
  return keys.length === Object.keys(now).length && keys.every((key) => Object.hasOwn(now, key) && same(was[key], now[key]));
}

type Given = keyof ScreenProps;

/**
 * Draws a look's screen, and again only when something it reads has changed: Stats has no need to
 * be drawn because the track moved on a second. Which props a screen reads differs from look to
 * look, so it is not listed anywhere: each notes itself in `read` as the screen takes it. For that
 * the screen is called here and not made an element of, which would read them all. It has its
 * state and hooks as ever, in this component, so another screen needs another `key`.
 */
const Screen = memo(
  function Screen({ draw, given, read }: { draw: (props: ScreenProps) => ReactNode; given: ScreenProps; read: Set<Given> }) {
    const props = {} as ScreenProps;
    for (const name of Object.keys(given) as Given[]) {
      Object.defineProperty(props, name, {
        enumerable: true,
        get: () => {
          read.add(name);
          return given[name];
        },
      });
    }
    return draw(props);
  },
  (was, now) => was.draw === now.draw && was.read === now.read && [...now.read].every((name) => same(was.given[name], now.given[name])),
);

/** What fills the space under the tabs: the look's own screen, or what stands in for it. */
export function Body({
  kind,
  settings,
  frozen,
  now,
  screen,
}: {
  kind: Layers["body"];
  settings: Settings;
  frozen: boolean;
  /** The time of day the PC-off screen shows. Undefined when it is not known. */
  now: WallClock | undefined;
  /** What the look's screen is handed. */
  screen: ScreenProps;
}) {
  const { stats, pomodoro, link, linkReason, staleSec } = screen;
  const { NowPlaying, Pomodoro, Stats, Deck } = LOOK_PARTS[settings.look];
  const draw = { now: NowPlaying, pomodoro: Pomodoro, stats: Stats, deck: Deck }[settings.screen] as (props: ScreenProps) => ReactNode;
  const which = `${settings.screen} ${settings.look}`;
  const shown = useUncovered(kind);
  const [read] = useState(() => new Set<Given>());
  // The same function for good, so a new one from above is no reason to draw the screen again.
  const openNow = useRef(screen.open);
  openNow.current = screen.open;
  const open = useCallback((to: ScreenId) => openNow.current?.(to), []);
  if (!shown) return null;
  // The buddy naps beside the words, unless it is switched off.
  const napping = settings.buddyShows === "off" ? undefined : <Mascot kind={buddyFor(settings)} state="nap" size={150} still={frozen} />;
  return (
    <ErrorBoundary resetKey={which}>
      {shown === "pcOff" && <PcOff pc={stats.pc} pomodoro={pomodoro} link={link} linkReason={linkReason} staleSec={staleSec} now={now} />}
      {shown === "connecting" && (
        <Empty
          title={CONNECTING}
          line={`Music, stats and the Deck show up once ${stats.pc.trim() || "the PC"} answers. The timer works without it.`}
          art={settings.buddyShows === "off" ? undefined : <Mascot kind={buddyFor(settings)} state="idle" size={150} still={frozen} />}
        />
      )}
      {shown === "empty" && settings.screen === "now" && (
        <Empty title={NOTHING_PLAYING} line={`Start something on ${pcName(stats.pc)} and it shows up here.`} art={napping} />
      )}
      {shown === "empty" && settings.screen === "deck" && (
        <Empty title={NO_TILES} line="Tiles you set up on the PC show up here." art={napping} />
      )}
      {shown === "screen" && <Screen key={which} draw={draw} given={screen.open ? { ...screen, open } : screen} read={read} />}
    </ErrorBoundary>
  );
}
