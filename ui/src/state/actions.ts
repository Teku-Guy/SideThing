import type { Phase } from "../data/types";

/**
 * Everything a screen can ask for. Screens call these and never change data themselves.
 * Today the stand-in state answers them; later the same calls go to the device core.
 */
export interface Actions {
  /** Play if paused, pause if playing. */
  togglePlay(): void;
  /** Jump within the track by this many seconds, forward or back. Does nothing on a live stream. */
  seekBy(seconds: number): void;
  nextTrack(): void;
  previousTrack(): void;
  /** Change the volume by this much of the whole range, such as 0.05 or -0.05. */
  volumeBy(share: number): void;
  /** Before a session: start one with the two lengths that are set. During one: pause it, or go on. */
  togglePomodoro(): void;
  /** Start a session with the two lengths that are set. Does nothing while there is one. */
  startSession(): void;
  /** Leave this phase for the next one, which runs at once, also from a pause. Back undoes it for five seconds. */
  skipPhase(): void;
  /** Stop, asking first when the session has run for over a minute (`confirmStop` in the data shows the question). */
  askStop(): void;
  /** Yes, stop: ends the session and shows what it came to. */
  confirmStop(): void;
  /** No, keep going. The timer went on meanwhile. */
  cancelStop(): void;
  /** Put away the notice that a phase has just begun. The timer goes on. */
  dismissTurn(): void;
  /** Put away the summary. The two lengths are there again, ready to start. */
  dismissSummary(): void;
  /** A length was tapped before a session: open it for the dial and for the minus and the plus, or close it when it is open. */
  openLength(which: Phase): void;
  /** Make a length longer or shorter by so many minutes, inside `LIMITS`. Only before a session. It is remembered. */
  adjustLength(which: Phase, deltaMin: number): void;
  /** @deprecated `skipPhase`. */
  skipBlock(): void;
  /** @deprecated There is no Reset any more: this is `askStop`. */
  resetBlock(): void;
  /** @deprecated `adjustLength("work", deltaMin)`. */
  adjustBlockMinutes(deltaMin: number): void;
  /** Run a tile of the open deck page by its id; its `status` says how it goes. A tile that needs a hold does not run this way. */
  runTile(id: string): void;
  /**
   * A finger or the dial went down on a tile that needs a full hold (Sleep, Shut down). The
   * tile runs only if the hold lasts; `holdEnd` before then cancels it.
   */
  holdStart(id: string): void;
  /** The finger came up, or left the tile. */
  holdEnd(): void;
  /** The track bar was tapped: the dial moves through the track until it is left alone. */
  scrubStart(): void;
  /** Show a deck page by its index. One past the end shows the last page. */
  showDeckPage(index: number): void;
}

/** Actions that do nothing, for a screen drawn on its own (a test, a preview). */
export const NO_ACTIONS: Actions = {
  togglePlay() {},
  seekBy() {},
  nextTrack() {},
  previousTrack() {},
  volumeBy() {},
  togglePomodoro() {},
  startSession() {},
  skipPhase() {},
  askStop() {},
  confirmStop() {},
  cancelStop() {},
  dismissTurn() {},
  dismissSummary() {},
  openLength() {},
  adjustLength() {},
  skipBlock() {},
  resetBlock() {},
  adjustBlockMinutes() {},
  runTile() {},
  holdStart() {},
  holdEnd() {},
  scrubStart() {},
  showDeckPage() {},
};
