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
export const canSleep = (on: Pick<FrontInput, "settingsOpen" | "blockEnded">) => !on.settingsOpen && !on.blockEnded;

export interface LayersInput extends FrontInput {
  screen: ScreenId;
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
  /** What fills the space under the tabs. */
  body: "screen" | "pcOff" | "empty";
  settings: boolean;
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
  const empty = (on.screen === "now" && !on.hasTrack) || (on.screen === "deck" && on.tileCount === 0);
  // While the dial scrubs it is not the volume. In the home the buddy says the volume instead.
  const volume = ((on.volumeTurned && !on.scrubbing) || on.moment === "vol") && uncovered && !home;
  const hold = on.holding && uncovered;
  return {
    body: pcOff ? "pcOff" : empty ? "empty" : "screen",
    settings: on.settingsOpen,
    home,
    glance: front.alwaysOn && !dimmed,
    blockDone: on.blockEnded && uncovered,
    hold,
    peek: on.peeking && uncovered,
    volume,
    // From every screen but the timer's own. A frozen page is a picture of one screen alone.
    frame: uncovered && (on.moment === "frame" || (!on.frozen && on.timerRunning && !timerOnly)),
    // An empty screen draws its own napping buddy.
    buddy: on.buddies && on.pcOn && uncovered && !home && !empty && !on.blockEnded,
    buddyUnder: on.blockEnded || on.peeking ? undefined : volume ? "volume" : hold ? "hold" : undefined,
  };
}
