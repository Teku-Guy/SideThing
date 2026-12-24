import type { Reading, SampleData } from "../data/types";
import { reduce } from "./standin";

/**
 * `?scene=stress`: every reading on the screen changes on every tick, to see whether memory grows on
 * the device over hours of redrawing. The stats have already taken their `drift()` step; this makes
 * sure that each one really moved, cycles the deck's tiles, and keeps the music and the timer going.
 */

/** `after`, or one `step` away from it when it is still what it was `before`. */
function moved(before: Reading, after: Reading, step: number, max = Infinity): Reading {
  if (after === undefined || after !== before) return after;
  const next = after + step <= max ? after + step : after - step;
  return Math.round(next * 10) / 10;
}

/** The newest reading of a sparkline, put right after the reading itself was moved. */
const endingIn = (history: number[], reading: Reading) => (history.length === 0 || reading === undefined ? history : [...history.slice(0, -1), reading]);

/** One tile after another runs, answers and is quiet again. It leaves alone the tiles in `busy`, which the person ran. */
function cycleTiles(data: SampleData, count: number, busy: readonly string[]): SampleData {
  // On every page: another one may have been opened since the tile was run.
  const ours = data.deck.pages.flatMap((page) => page.tiles).filter((tile) => !busy.includes(tile.id));
  const running = ours.find((tile) => tile.status === "running");
  if (running) return reduce(data, { type: "tileAnswer", id: running.id, ok: true });
  const ended = ours.find((tile) => tile.status !== undefined);
  const quiet = ended ? reduce(data, { type: "tileQuiet", id: ended.id }) : data;
  const free = quiet.deck.tiles.filter((tile) => !tile.hold && !busy.includes(tile.id));
  // Two ticks for each tile, so half the count is the number of the tile.
  const next = free[Math.floor(count / 2) % free.length];
  return next ? reduce(quiet, { type: "runTile", id: next.id }) : quiet;
}

/**
 * One tick of the stress scene. `before` is the data as it was drawn last, `after` the same with
 * this tick's time and drift, and `count` the number of the tick.
 */
export function stressed(before: SampleData, after: SampleData, count: number, busy: readonly string[], now?: number): SampleData {
  const { stats } = after;
  const cpuLoad = moved(before.stats.cpuLoad, stats.cpuLoad, 1, 100);
  const next: SampleData = {
    ...after,
    stats: {
      ...stats,
      cpuLoad,
      cpuHistory: endingIn(stats.cpuHistory, cpuLoad),
      ramUsedGb: moved(before.stats.ramUsedGb, stats.ramUsedGb, 0.1, stats.ramTotalGb),
      gpus: stats.gpus.map((gpu, i) => {
        const last = before.stats.gpus[i];
        const load = moved(last?.load, gpu.load, 1, 100);
        const tempC = moved(last?.tempC, gpu.tempC, 0.1);
        return {
          ...gpu,
          load,
          history: endingIn(gpu.history, load),
          watts: moved(last?.watts, gpu.watts, 1),
          // Up a little and down again, so that it stays where it was for hours.
          usedGb: gpu.usedGb === undefined ? undefined : Math.round((gpu.usedGb + (count % 2 === 0 ? 0.1 : -0.1)) * 10) / 10,
          ...(tempC !== undefined && { tempC }),
        };
      }),
      engines: stats.engines.map((engine, i) => {
        const rate = engine.running ? moved(before.stats.engines[i]?.tokensPerSec, engine.tokensPerSec, 0.1) : undefined;
        return rate === undefined ? engine : { ...engine, tokensPerSec: rate };
      }),
    },
  };
  // A block that ends goes straight into the next: its full screen would hide what is being measured.
  const goingOn = next.pomodoro.finished === undefined ? next : reduce(next, { type: "togglePomodoro", now });
  return cycleTiles(goingOn, count, busy);
}
