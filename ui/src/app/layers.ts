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
  blockEnded: boolean;
  /** A button is held to peek at its screen, or the address asks for it. */
  peeking: boolean;
  /** Nothing has been touched for as long as the always-on display waits. */
  idle: boolean;
  /** The PC went off a moment ago and the buddy is saying goodbye: it stays up meanwhile. */
  leaving?: boolean;
  /** A block ended and nobody has come for as long as the always-on display waits. */
  doneRested?: boolean;
}

export interface Front {
  /** The Buddy home can be open: Settings, a block that just ended and Buddies being off all close it. */
  homeFits: boolean;
  /** The Buddy home, opened by a tap. */
  home: boolean;
  /** The always-on display, whichever of the two it is. */
  alwaysOn: boolean;
  /** Something is over the screen, so nothing on it can be selected. The block-done screen is told apart. */
  covered: boolean;
}

export function frontOf(on: FrontInput): Front {
  const homeFits = on.buddies && !on.settingsOpen && !on.blockEnded;
  const home = homeFits && ((on.homeWanted && on.pcOn) || on.moment === "home");
  return {
    homeFits,
    home,
    alwaysOn: on.moment === "glance" || on.moment === "aod" || (on.idle && canSleep(on)),
    covered: on.settingsOpen || home || on.peeking,
  };
}

/** The always-on display stays away while Settings or the block-done screen is up. */
export const canSleep = (on: Pick<FrontInput, "settingsOpen" | "blockEnded" | "doneRested">) => !on.settingsOpen && (!on.blockEnded || on.doneRested === true);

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
  blockDone: boolean;
  hold: boolean;
  peek: boolean;
  volume: boolean;
  /** The line round the screen while a block runs. */
  frame: boolean;
  /** The small buddy on the screens. */
  buddy: boolean;
  /** What the small buddy has to stand out from. A block that just ended and a peek stay on top of it. */
  buddyUnder: "volume" | "hold" | undefined;
}

export function layersOf(on: LayersInput): Layers {
  const front = frontOf(on);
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
  const hold = on.holding && uncovered;
  const glance = front.alwaysOn && !dimmed;
  // What hides everything under it: there is no use in drawing that again every second.
  const hidden = home !== null || glance || on.blockEnded || on.settingsOpen;
  return {
    body: hidden ? null : connecting ? "connecting" : pcOff ? "pcOff" : empty ? "empty" : "screen",
    home,
    glance,
    // Over Settings too, which then closes: a block must never end unseen.
    blockDone: on.blockEnded && !front.alwaysOn,
    hold,
    peek: on.peeking && uncovered && !on.blockEnded,
    volume,
    // From every screen but the timer's own. A frozen page is a picture of one screen alone.
    frame: !hidden && (on.moment === "frame" || (!on.frozen && on.timerRunning && !timerOnly)),
    // An empty screen draws its own napping buddy, and one that waits for the link a big one that is awake.
    buddy: on.buddies && (on.pcOn || on.leaving === true) && uncovered && !home && !empty && !connecting && !on.blockEnded,
    buddyUnder: on.blockEnded || on.peeking ? undefined : volume ? "volume" : hold ? "hold" : undefined,
  };
}
