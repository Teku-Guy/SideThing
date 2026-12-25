// What the screens show. These are the UI's own shapes, not the wire protocol:
// when the backend is connected, one adapter will fill them from protocol frames.

import type { IconName } from "../components/Icon";

export interface Media {
  title: string;
  artist: string;
  /** The machine it is playing on, such as "Desktop". */
  device: string;
  /** The app playing it, such as "Spotify". Looks join the two in their own order. */
  app: string;
  positionSec: number;
  /** 0 for something with no end, such as a radio stream. */
  durationSec: number;
  playing: boolean;
  /** 0 to 1. 0 when it is not known: write it with `volumeText()`, which can tell the two apart. */
  volume: number;
  /** False when nobody reported the volume. Left out when it is known. */
  volumeKnown?: false;
  /** Where the sound comes out, such as "Desktop speakers". */
  output: string;
}

export interface PomodoroBlock {
  kind: "work" | "break";
  /** 0 when the length is not known. Write it with `blockLength()`, which gives "–" then. */
  minutes: number;
}

export interface Pomodoro {
  /** Seconds left in the block that is running. */
  leftSec: number;
  /** Index into blocks of the one that is running. */
  current: number;
  blocks: PomodoroBlock[];
  running: boolean;
  /** Clock time the running block ends, already formatted, such as "3:10 PM". "" while it stands still. */
  endsAt: string;
  /**
   * Set when a block has just run out: the index of the block that ended. `current` is already
   * the next block, waiting to be started or skipped. Unset the rest of the time.
   */
  finished?: number;
}

/**
 * A figure the machine may not report. Undefined is "not known", which is never the same as 0. The
 * helpers in `stats.ts` take it as it is and write "–" for it, so a look needs no check of its own.
 */
export type Reading = number | undefined;

export interface Gpu {
  name: string;
  /** Recent load, oldest first, each 0 to 100. Drawn as a sparkline. */
  history: number[];
  /** 0 to 100. */
  load: Reading;
  usedGb: Reading;
  totalGb: Reading;
  watts: Reading;
  /** Temperature in degrees Celsius, when the machine reports one. Some looks show it. */
  tempC?: number;
}

export interface Engine {
  name: string;
  running: boolean;
  tokensPerSec?: number;
  model?: string;
}

export interface Stats {
  pc: string;
  cpuLoad: Reading;
  cpuThreads: Reading;
  /** Recent CPU load, oldest first, each 0 to 100. */
  cpuHistory: number[];
  ramUsedGb: Reading;
  ramTotalGb: Reading;
  /** Recent RAM use as a share of the total, oldest first, each 0 to 100. */
  ramHistory: number[];
  gpus: Gpu[];
  engines: Engine[];
}

export type DeckIcon = IconName;

export interface DeckTile {
  id: string;
  label: string;
  icon: DeckIcon;
  /** What its last run is doing. Unset when it has not run, or ran a while ago. */
  status?: "running" | "ok" | "failed";
  /** What the PC said about the last run, such as why it failed. */
  message?: string;
  /** A short result shown on the tile, such as "Done". Set together with the status "ok". */
  result?: string;
  /** True for actions that only run after a full hold. */
  hold?: boolean;
}

export interface DeckPage {
  name: string;
  tiles: DeckTile[];
}

export interface Deck {
  greeting: string;
  /** Every page with its own tiles. */
  pages: DeckPage[];
  /** Index into pages of the one that is open. */
  page: number;
  /** The tiles of the page that is open, for the screens to read. 8 at most: `normalise()` splits a longer page. */
  tiles: DeckTile[];
  recent: string[];
}

/**
 * How the link to the PC stands:
 * - `ok`: it can be used. The same as `pcOn`.
 * - `connecting`: no result to show yet, also before the core has said anything.
 * - `pairing`: the PC offered to pair, and waits for an answer.
 * - `attention`: a person has to do something. `linkReason` says what.
 * - `unreachable`: there is no link. The PC may be off, or on with its agent stopped: nobody knows.
 * - `off`: the PC is known to be asleep or off.
 */
export type LinkState = "ok" | "connecting" | "pairing" | "attention" | "unreachable" | "off";

/** Why the link needs a person. */
export type LinkReason = "not_paired" | "paired_elsewhere" | "agent_unavailable" | "pairing_failed" | "device_storage";

export interface SampleData {
  /** False while the PC cannot be used, for whatever reason: no music, stats or deck, only what the device does itself. */
  pcOn: boolean;
  /** Why the PC can or cannot be used, when the source says so. Read it with `linkOf()`, which fills it in from `pcOn`. */
  link?: LinkState;
  /** Only with the link state "attention". */
  linkReason?: LinkReason;
  /** Whole seconds since the PC last sent its stats, once that is too long ago for them to count. Left out while they are fresh, and when none ever came. */
  staleSec?: number;
  media: Media;
  pomodoro: Pomodoro;
  stats: Stats;
  deck: Deck;
}
