/**
 * The one vocabulary. The same fact is written with the same words on every look and in every
 * moment, so a word that appears on more than one screen lives here and nowhere else.
 */

/** A figure nobody reported, or one that makes no sense. An en dash, never "0". */
export const UNKNOWN = "–";

/** A deck tile that has run. */
export const DONE = "Done";
/** A deck tile that is running now. */
export const WORKING = "Working…";
/** A deck tile whose action failed. */
export const DIDNT_WORK = "Didn't work";
/** A deck tile that only runs after a full hold, and has not run. */
export const HOLD_TO_RUN = "Hold to run";

/** An engine that is stopped. */
export const NOT_RUNNING = "Not running";
/** An engine that is up and not writing, and a block that has not been started. */
export const READY = "Ready";

/** After the PC's name when it cannot be reached: "Desktop is asleep or off". */
export const PC_AWAY = "is asleep or off";

/** The two kinds of block. */
export const WORK = "Work";
export const BREAK = "Break";
/** A block stopped part way. */
export const PAUSED = "Paused";
/** A block that is counting down with no end time known. */
export const RUNNING = "Running";
/** The last block of the session has ended. */
export const SESSION_DONE = "Session done";

/** What plays has no end, such as a radio stream. In place of a position and a length. */
export const LIVE = "Live";
/** No track. */
export const NOTHING_PLAYING = "Nothing playing";
/** No blocks. */
export const NO_TIMER = "No timer set";
