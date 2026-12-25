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
  /** Pause the running block, or carry on with it. */
  togglePomodoro(): void;
  /** Move on to the next block. It waits, ready, until it is started. After the last one the session is over. */
  skipBlock(): void;
  /** Stop, and put the current block back to its full length, ready to set or start again. */
  resetBlock(): void;
  /** Make the current block this many minutes longer or shorter. Only while it is ready (`isReady`). */
  adjustBlockMinutes(deltaMin: number): void;
  /** Put away the notice that a block ended. The next block stays ready: nothing starts and nothing is lost. */
  dismissBlockDone(): void;
  /** Stop: the current block is ready again. If a block had just ended, the first block is. */
  stopTimer(): void;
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
  skipBlock() {},
  resetBlock() {},
  adjustBlockMinutes() {},
  dismissBlockDone() {},
  stopTimer() {},
  runTile() {},
  holdStart() {},
  holdEnd() {},
  scrubStart() {},
  showDeckPage() {},
};
