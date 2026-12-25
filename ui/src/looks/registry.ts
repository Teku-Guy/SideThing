import type { ComponentType } from "react";
import type { Deck, LinkReason, LinkState, Media, PomodoroTimer, Stats } from "../data/types";
import type { Focus } from "../focus";
import type { ScreenId } from "../settings";
import type { Actions } from "../state/actions";
import type { LookId } from "./ids";
import * as aurora from "./aurora";
import * as bento from "./bento";
import * as canvas from "./canvas";
import * as carMode from "./car-mode";
import * as greenRoom from "./green-room";
import * as liquid from "./liquid";
import * as mono from "./mono";
import * as vinyl from "./vinyl";

/**
 * What every look provides. Looks lay the same data out differently, so each has its own tab
 * bar and its own four screens, built from the shared components where they fit. Screens are
 * handed the data to show and the actions their controls call; they keep no data of their own.
 */
/**
 * What every screen is handed: all the data there is, and the actions its controls call. A
 * screen takes what it shows. Most show one kind of data; some looks put a little of another
 * screen on each one (Bento's Now playing has a card for the timer and one for the first GPU).
 */
export interface ScreenProps {
  media: Media;
  pomodoro: PomodoroTimer;
  stats: Stats;
  deck: Deck;
  actions: Actions;
  /**
   * What the dial has selected: the highlighted tile (Deck) or control (Pomodoro), in reading
   * order, and whether the track bar has the dial (Now playing). Left out, nothing is.
   * On Pomodoro `setting` is the length that is open before a session, "work" or "break", and `preset`
   * the highlighted preset, while `index` is null. See `Focus` in focus.ts.
   */
  focus?: Focus;
  /** False while the PC cannot be used, for whatever reason. Left out, it can. */
  pcOn?: boolean;
  /** Why the PC cannot be used, and with "attention" what a person has to do. Write it with `awayLine()` (components/lines.ts). */
  link?: LinkState;
  linkReason?: LinkReason;
  /** Seconds since the PC last sent its stats, once they are too old to count. Write it with `lastSeen()`. */
  staleSec?: number;
  /** Goes to another screen: for a small card of one screen drawn on another (a mini player). */
  open?: (screen: ScreenId) => void;
}

/** What every look's tab bar is handed. */
export interface TabsProps {
  current: ScreenId;
  onPick: (screen: ScreenId) => void;
  /** Screens to draw dimmed: they need the PC, and it cannot be used, for whatever reason. The one in front is never among them. */
  dim?: ScreenId[];
  /** Opens Settings. When it is given, the bar draws a gear at its far right, at least 48 px. */
  onSettings?: () => void;
}

export interface LookParts {
  /** Optional: something the look draws behind every screen, under the tabs and the content. */
  Backdrop?: ComponentType;
  Tabs: ComponentType<TabsProps>;
  NowPlaying: ComponentType<ScreenProps>;
  Pomodoro: ComponentType<ScreenProps>;
  Stats: ComponentType<ScreenProps>;
  Deck: ComponentType<ScreenProps>;
}

/** One entry per look id: leaving a look out is a type error. */
export const LOOK_PARTS: Record<LookId, LookParts> = {
  "green-room": greenRoom,
  mono,
  vinyl,
  bento,
  canvas,
  aurora,
  "car-mode": carMode,
  liquid,
};
