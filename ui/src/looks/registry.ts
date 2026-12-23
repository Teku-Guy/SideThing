import type { ComponentType } from "react";
import type { Deck, Media, Pomodoro, Stats } from "../data/types";
import type { ScreenId } from "../settings";
import type { LookId } from "./ids";
import * as greenRoom from "./green-room";
import * as mono from "./mono";

/**
 * What every look provides. Looks lay the same data out differently, so each has its own tab
 * bar and its own four screens, built from the shared components where they fit.
 */
export interface LookParts {
  Tabs: ComponentType<{ current: ScreenId; onPick: (screen: ScreenId) => void }>;
  NowPlaying: ComponentType<{ media: Media }>;
  Pomodoro: ComponentType<{ pomodoro: Pomodoro; media: Media }>;
  Stats: ComponentType<{ stats: Stats; media: Media }>;
  Deck: ComponentType<{ deck: Deck; media: Media }>;
}

/** One entry per look id: leaving a look out is a type error. */
export const LOOK_PARTS: Record<LookId, LookParts> = {
  "green-room": greenRoom,
  mono,
};
