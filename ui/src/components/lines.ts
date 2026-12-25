import { tileNote, tileNoteShort } from "../data/deck";
import { volumeText } from "../data/media";
import type { DeckTile, LinkReason, LinkState, Media, PomodoroTimer } from "../data/types";
import { BACK_TO_UNDO, CONNECTING, linkLine, linkOf, PRESS_TO_CHANGE, PRESS_TO_USE, TURN_TO_CHOOSE, TURN_TO_SET, UNKNOWN, VOLUME_UNKNOWN } from "../data/words";
import { SETUP_STOPS, type Focus } from "../focus";

/** What a screen is told of the link to the PC. */
export interface Link {
  /** Left out, the PC can be used. */
  pcOn?: boolean;
  link?: LinkState;
  linkReason?: LinkReason;
}

/**
 * Why the PC cannot be used, on one line: "Desktop is asleep or off" only when that is known,
 * "Desktop is offline" when there is just no link, "Connecting…" before there is a result. "" while
 * the PC can be used, so it also says whether to draw what the PC sends.
 */
export function awayLine({ pcOn = true, link, linkReason }: Link, pc: string | undefined): string {
  const state = linkOf({ pcOn, link });
  return state === "connecting" ? CONNECTING : linkLine(state, pc, linkReason);
}

/**
 * The quiet hint on a Pomodoro screen: "Back to undo" for the few seconds after a skip, "Turn to set ·
 * press to keep" while a length is open, and before a session, with nothing open, what a press does
 * where the highlight is: "Press to use" on a preset, "Press to change" on a length, "Turn to choose ·
 * press to start" on Start. "" when there is none, so give it a place of a fixed height.
 */
export function timerHint(focus: Focus | undefined, pomodoro?: Pick<PomodoroTimer, "state">): string {
  if (focus?.undo) return BACK_TO_UNDO;
  if (focus?.setting) return TURN_TO_SET;
  if (pomodoro?.state !== "setup" || !focus) return "";
  if (focus.preset !== undefined) return PRESS_TO_USE;
  // The highlight is on a length, or on Start.
  return focus.index === null || SETUP_STOPS[focus.index] === "start" ? TURN_TO_CHOOSE : PRESS_TO_CHANGE;
}

/** True when somebody reported the volume. When not, draw no bar for it: an empty one would say 0. */
export function hasVolume(media: Pick<Media, "volume" | "volumeKnown">): boolean {
  return volumeText(media) !== UNKNOWN;
}

/** The volume for a screen reader, and for the buddy to say: "Volume 60%", or "Volume not known". */
export function volumeLabel(media: Pick<Media, "volume" | "volumeKnown">): string {
  return hasVolume(media) ? `Volume ${volumeText(media)}` : VOLUME_UNKNOWN;
}

/** The widest a note may be to fit one line of a tile a quarter of the screen wide, in small letters at 14 px. */
const NOTE_LINE = 22.5;
/** About how wide a text is, counted in small letters: capitals take more room, and M and W the most. */
const lettersOf = (text: string) =>
  [...text].reduce((sum, letter) => sum + (/[MW@%]/.test(letter) ? 1.8 : /[mw]/.test(letter) ? 1.4 : /\p{Lu}/u.test(letter) ? 1.35 : letter > "\u0530" && letter !== "…" ? 1.8 : 1), 0);

/**
 * `tileNote()` for a look that has one line for it: why a tile failed when all of it fits there, and
 * otherwise "Didn't work", because a reason that is cut says nothing.
 */
export function oneLineNote(tile: DeckTile): string {
  const note = tileNote(tile);
  return lettersOf(note) <= NOTE_LINE ? note : tileNoteShort(tile);
}
