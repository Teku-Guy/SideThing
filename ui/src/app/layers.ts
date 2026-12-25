import type { TimerNotice } from "../data/pomodoro";
import type { LinkState } from "../data/types";
import type { ScreenId } from "../settings";

/**
 * What is up over the screens, decided in one place. `frontOf` says what has taken the front, which
 * the dial and a hold must know before they act. `layersOf` adds what only shows, and says
 * everything the app draws.
 */
export interface FrontInput {
  /** The moment the address keeps on screen, if any. */
  moment: string | null;
  pcOn: boolean;
  buddies: boolean;
  settingsOpen: boolean;
  /** The buddy was tapped, and its home not left since. */
  homeWanted: boolean;
  /** What the timer shows over the screens: the Stop question, the summary, or a phase that has just begun. */
  notice: TimerNotice | null;
  /** A button is held to peek at its screen, or the address asks for it. */
  peeking: boolean;
  /** Nothing has been touched for as long as the always-on display waits. */
  idle: boolean;
  /** The PC went off a moment ago and the buddy is saying goodbye: it stays up meanwhile. */
  leaving?: boolean;
}

export interface Front {
  /** The Buddy home can be open: Settings, the Stop question, the summary and Buddies being off all close it. A changeover only shows over it for a moment. */
  homeFits: boolean;
  /** The Buddy home, opened by a tap. */
  home: boolean;
  /** The always-on display, whichever of the two it is. */
  alwaysOn: boolean;
  /** Something is over the screen, so nothing on it can be selected. What the timer shows is told apart. */
  covered: boolean;
}

export function frontOf(on: FrontInput): Front {
  const homeFits = on.buddies && !on.settingsOpen && !asks(on);
  const home = homeFits && ((on.homeWanted && on.pcOn) || on.moment === "home");
  return {
    homeFits,
    home,
    alwaysOn: on.moment === "glance" || on.moment === "aod" || (on.idle && canSleep(on)),
    covered: on.settingsOpen || home || on.peeking,
  };
}

/** The Stop question and the summary are about something the person has just done, so they hold the front. */
const asks = ({ notice }: Pick<FrontInput, "notice">) => notice === "stop" || notice === "summary";

/** The always-on display stays away while Settings, the Stop question or the summary is up. A changeover it shows itself. */
export const canSleep = (on: Pick<FrontInput, "settingsOpen" | "notice">) => !on.settingsOpen && !asks(on);

export interface LayersInput extends FrontInput {
  screen: ScreenId;
  /** How the link to the PC stands. */
  link: LinkState;
  frozen: boolean;
  hasTrack: boolean;
  tileCount: number;
  timerRunning: boolean;
  scrubbing: boolean;
  /** The dial changed the volume a moment ago. */
  volumeTurned: boolean;
  /** A tile is being held, or the address asks for it. */
  holding: boolean;
}

export interface Layers {
  /** What fills the space under the tabs. Null while something fills the whole stage and hides it. */
  body: "screen" | "pcOff" | "connecting" | "empty" | null;
  /** The Buddy home: its room, or dimmed as the always-on display. */
  home: "room" | "dimmed" | null;
  /** The plain always-on display. */
  glance: boolean;
  /** The notice that a phase has just begun, over everything but the always-on display. */
  turn: boolean;
  /** The Stop question, a card over the timer's screen. */
  stop: boolean;
  /** What the session came to, over the whole screen. */
  summary: boolean;
  hold: boolean;
  peek: boolean;
  volume: boolean;
  /** The line round the screen while a block runs. */
  frame: boolean;
  /** The small buddy on the screens. */
  buddy: boolean;
  /** What the small buddy has to stand out from. A peek stays on top of it. */
  buddyUnder: "volume" | "hold" | undefined;
}

export function layersOf(on: LayersInput): Layers {
  const front = frontOf(on);
  const turn = on.notice === "turn" && !front.alwaysOn;
  const summary = on.notice === "summary" && !front.alwaysOn;
  const stop = on.notice === "stop" && !front.alwaysOn && !on.settingsOpen;
  const uncovered = !on.settingsOpen;
  // The always-on display is the buddy's home, dimmed, when Buddies is on. `moment=glance` is
  // always the plain one and `moment=aod` always the home.
  const dimmed = front.alwaysOn && on.moment !== "glance" && (on.moment === "aod" || on.buddies);
  const home = dimmed ? "dimmed" : front.home ? "room" : null;
  const timerOnly = on.screen === "pomodoro";
  // With the PC off only the timer still works, so only its screen is left as it is.
  const pcOff = !on.pcOn && (!timerOnly || on.moment === "off");
  // Before the link has a result nobody knows whether the PC is off, so that is not said: it is a
  // moment of waiting, with nothing to do about it.
  const connecting = pcOff && on.link === "connecting";
  const empty = (on.screen === "now" && !on.hasTrack) || (on.screen === "deck" && on.tileCount === 0);
  // While the dial scrubs it is not the volume. In the home the buddy says the volume instead.
  // Nor does it hide a peek.
  const volume = ((on.volumeTurned && !on.scrubbing && !on.peeking) || on.moment === "vol") && uncovered && !home;
  const hold = on.holding && uncovered && !on.notice;
  const glance = front.alwaysOn && !dimmed;
  // What hides everything under it: there is no use in drawing that again every second.
  const hidden = home !== null || glance || turn || summary || on.settingsOpen;
  return {
    body: hidden ? null : connecting ? "connecting" : pcOff ? "pcOff" : empty ? "empty" : "screen",
    home,
    glance,
    // Over Settings too, which stays open: the notice goes by itself.
    turn,
    stop,
    summary,
    hold,
    peek: on.peeking && uncovered && !on.notice,
    volume,
    // From every screen but the timer's own. A frozen page is a picture of one screen alone.
    frame: !hidden && (on.moment === "frame" || (!on.frozen && on.timerRunning && !timerOnly)),
    // An empty screen draws its own napping buddy, and one that waits for the link a big one that is awake.
    buddy: on.buddies && (on.pcOn || on.leaving === true) && uncovered && !home && !empty && !connecting && !turn && !summary,
    buddyUnder: turn || summary || on.peeking ? undefined : volume ? "volume" : hold ? "hold" : undefined,
  };
}
