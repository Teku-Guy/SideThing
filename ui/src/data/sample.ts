import type { SampleData } from "./types";

/** Thirty made-up readings that wander around a level, for the sparklines. */
export function wander(level: number, seed: number): number[] {
  return Array.from({ length: 30 }, (_, i) =>
    Math.round(Math.max(0, Math.min(100, level + Math.sin(i * seed) * 12 + Math.cos(i * 1.7 + seed) * 8))),
  );
}

/** Made-up data, the same values the prototype shows, so screenshots can be compared. */
export const SAMPLE: SampleData = {
  pcOn: true,
  media: {
    title: "Night Drive",
    artist: "Lumen Fields",
    device: "Desktop",
    app: "Spotify",
    positionSec: 108,
    durationSec: 252,
    playing: true,
    volume: 0.6,
    output: "Desktop speakers",
  },
  pomodoro: {
    leftSec: 37 * 60 + 42,
    current: 0,
    blocks: [
      { kind: "work", minutes: 50 },
      { kind: "break", minutes: 10 },
      { kind: "work", minutes: 50 },
    ],
    running: true,
    endsAt: "3:10 PM",
  },
  stats: {
    pc: "Desktop",
    cpuLoad: 23,
    cpuThreads: 16,
    cpuHistory: wander(23, 0.9),
    ramUsedGb: 21.2,
    ramTotalGb: 32,
    ramHistory: wander(66, 0.4),
    gpus: [
      { name: "GPU 0", history: wander(87, 1.3), load: 87, usedGb: 21.4, totalGb: 24, watts: 312, tempC: 71 },
      { name: "GPU 1", history: wander(12, 0.6), load: 12, usedGb: 2.1, totalGb: 16, watts: 38, tempC: 44 },
    ],
    engines: [
      { name: "Basalt", running: true, tokensPerSec: 42.6, model: "coder-q4" },
      { name: "llama.cpp", running: false },
    ],
  },
  deck: {
    greeting: "Good afternoon",
    pages: ["Everyday", "Models", "Streaming"],
    page: 0,
    tiles: [
      { id: "mute", label: "Mute Discord", icon: "mic" },
      { id: "record", label: "Record", icon: "rec", result: "Done" },
      { id: "terminal", label: "Terminal", icon: "term" },
      { id: "basalt", label: "Basalt", icon: "chip" },
      { id: "screenshot", label: "Screenshot", icon: "cam" },
      { id: "lock", label: "Lock PC", icon: "lock" },
      { id: "sleep", label: "Sleep", icon: "moon", hold: true },
      { id: "shutdown", label: "Shut down", icon: "power", hold: true },
    ],
    recent: ["Record", "Terminal", "Mute Discord", "Screenshot"],
  },
};
