import type { ComponentType } from "react";
import type { Deck, Media, Pomodoro, Stats } from "../data/types";
import type { ScreenId } from "../settings";
import type { Actions } from "../state/actions";
import type { LookId } from "./ids";
import * as bento from "./bento";
import * as greenRoom from "./green-room";
import * as mono from "./mono";
import * as vinyl from "./vinyl";

/**
 * What every look provides. Looks lay the same data out differently, so each has its own tab
 * bar and its own four screens, built from the shared components where they fit. Screens are
 * handed the data to show and the actions their controls call; they keep no data of their own.
 */
export interface LookParts {
  Tabs: ComponentType<{ current: ScreenId; onPick: (screen: ScreenId) => void }>;
  NowPlaying: ComponentType<{ media: Media; actions: Actions }>;
  Pomodoro: ComponentType<{ pomodoro: Pomodoro; media: Media; actions: Actions }>;
  Stats: ComponentType<{ stats: Stats; media: Media; actions: Actions }>;
  Deck: ComponentType<{ deck: Deck; media: Media; actions: Actions }>;
}

/** One entry per look id: leaving a look out is a type error. */
export const LOOK_PARTS: Record<LookId, LookParts> = {
  "green-room": greenRoom,
  mono,
  vinyl,
  bento,
};
