/**
 * Everything a screen can ask for. Screens call these and never change data themselves.
 * Today the stand-in state answers them; later the same calls go to the device core.
 */
export interface Actions {
  /** Play if paused, pause if playing. */
  togglePlay(): void;
  /** Jump within the track by this many seconds, forward or back. */
  seekBy(seconds: number): void;
  nextTrack(): void;
  previousTrack(): void;
  /** Change the volume by this much of the whole range, such as 0.05 or -0.05. */
  volumeBy(share: number): void;
  /** Pause the running block, or carry on with it. */
  togglePomodoro(): void;
  /** Move on to the next block. */
  skipBlock(): void;
  /** Start the running block again from its full length. */
  resetBlock(): void;
  /** Run a deck tile by its id. A tile that needs a hold does not run this way. */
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
  /** Show a deck page by its index. */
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
  runTile() {},
  holdStart() {},
  holdEnd() {},
  scrubStart() {},
  showDeckPage() {},
};
