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
  durationSec: number;
  playing: boolean;
  /** 0 to 1. */
  volume: number;
  /** Where the sound comes out, such as "Desktop speakers". */
  output: string;
}

export interface PomodoroBlock {
  kind: "work" | "break";
  minutes: number;
}

export interface Pomodoro {
  /** Seconds left in the block that is running. */
  leftSec: number;
  /** Index into blocks of the one that is running. */
  current: number;
  blocks: PomodoroBlock[];
  running: boolean;
  /** Clock time the running block ends, already formatted, such as "3:10 PM". */
  endsAt: string;
  /**
   * Set when a block has just run out: the index of the block that ended. `current` is already
   * the next block, waiting to be started or skipped. Unset the rest of the time.
   */
  finished?: number;
}

export interface Gpu {
  name: string;
  /** Recent load, oldest first, each 0 to 100. Drawn as a sparkline. */
  history: number[];
  /** 0 to 100. */
  load: number;
  usedGb: number;
  totalGb: number;
  watts: number;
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
  cpuLoad: number;
  cpuThreads: number;
  /** Recent CPU load, oldest first, each 0 to 100. */
  cpuHistory: number[];
  ramUsedGb: number;
  ramTotalGb: number;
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
  /** A short result shown on the tile, such as "Done". */
  result?: string;
  /** True for actions that only run after a full hold. */
  hold?: boolean;
}

export interface Deck {
  greeting: string;
  pages: string[];
  page: number;
  tiles: DeckTile[];
  recent: string[];
}

export interface SampleData {
  /** False while the PC is off or asleep: no music, stats or deck, only what the device does itself. */
  pcOn: boolean;
  media: Media;
  pomodoro: Pomodoro;
  stats: Stats;
  deck: Deck;
}
