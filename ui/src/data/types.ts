// What the screens show. These are the UI's own shapes, not the wire protocol:
// when the backend is connected, one adapter will fill them from protocol frames.

export interface Media {
  title: string;
  artist: string;
  /** Where it is playing, such as "Desktop · Spotify". */
  source: string;
  positionSec: number;
  durationSec: number;
  playing: boolean;
  /** 0 to 1. */
  volume: number;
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
}

export interface Gpu {
  name: string;
  /** 0 to 100. */
  load: number;
  usedGb: number;
  totalGb: number;
  watts: number;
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
  ramUsedGb: number;
  ramTotalGb: number;
  gpus: Gpu[];
  engines: Engine[];
}

export type DeckIcon = "mic" | "rec" | "term" | "chip" | "cam" | "lock" | "moon" | "power";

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
  media: Media;
  pomodoro: Pomodoro;
  stats: Stats;
  deck: Deck;
}
