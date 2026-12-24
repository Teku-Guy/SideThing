import { MiniPlayer } from "../../components/MiniPlayer";
import { Sparkline } from "../../components/Sparkline";
import type { Engine, Media, Stats } from "../../data/types";
import type { Actions } from "../../state/actions";

/** A reading that is missing or not a number reads as 0, so the screen never prints NaN. */
function reading(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : 0;
}

/** A reading written with one decimal and no trailing zero: "21.2", "32", "42.6". */
function amount(value: number | undefined): string {
  return String(Math.round(reading(value) * 10) / 10);
}

/** A load written as a whole percent: "23%". */
function percent(value: number | undefined): string {
  return `${Math.round(reading(value))}%`;
}

/** How hard a GPU has to work before its history is drawn in the warning colour. */
const HOT = 85;

/** One card in the row under the heading: a figure, a line about it, and its recent history. */
function StatCard({
  label,
  value,
  unit,
  detail,
  history,
  hot = false,
  busiest,
}: {
  label: string;
  value: string;
  /** A small word after the figure, such as "GB". */
  unit?: string;
  detail: string;
  history: number[];
  /** Draws the history in the warning colour, for a reading that is this high. */
  hot?: boolean;
  /** The buddy sits on the card that is working hardest. */
  busiest: boolean;
}) {
  return (
    <div
      className="min-w-0 overflow-hidden rounded-[10px] border border-fg/6 bg-card shadow-card"
      data-buddy-spot={busiest || undefined}
      data-buddy-at="top-right"
    >
      {/* The padding is on a wrapper, so the history below it can run from edge to edge. */}
      <div className="px-[14px] pt-[14px] pb-2">
        <div className="truncate text-[14px] font-bold tracking-[1.4px] text-sub uppercase">
          {label}
        </div>
        <div className="mt-[2px] truncate text-[36px] font-extrabold tracking-[-1.2px] tabular-nums">
          {value}
          {unit && <span className="text-[16px] tracking-normal text-sub">{` ${unit}`}</span>}
        </div>
        <div className="truncate text-[14px] text-sub">{detail}</div>
      </div>
      <Sparkline history={history} fill={hot ? "warn" : "acc"} className="block h-[60px] w-full" />
    </div>
  );
}

/** One engine: its name, what it is doing now, and what it is running. Not running says so in words. */
function EngineCard({ engine }: { engine: Engine }) {
  const rate = engine.tokensPerSec;
  const value = !engine.running
    ? ""
    : rate !== undefined && Number.isFinite(rate)
      ? `${amount(rate)} tok/s`
      : "Running";
  return (
    <div
      className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-[10px] gap-y-[2px] rounded-[10px] border border-fg/6 bg-card px-[14px] py-3 shadow-card ${
        engine.running ? "" : "text-sub"
      }`}
    >
      <b className="flex min-w-0 items-center gap-2 text-[16px] font-bold">
        <span
          aria-hidden="true"
          className={`size-2 flex-none rounded-full ${engine.running ? "bg-acc" : "bg-off"}`}
        />
        <span className="min-w-0 truncate">{engine.name}</span>
      </b>
      {/* The value is short and never cut: the name beside it is what gives way. */}
      <b className="text-[16px] font-bold whitespace-nowrap tabular-nums">{value}</b>
      <span className="truncate pl-4 text-[15px] text-sub">
        {engine.running ? (engine.model ?? "") : "Not running"}
      </span>
    </div>
  );
}

/** The Stats screen: the PC, what it is made of, and the engines on it, above the mini player. */
export function StatsScreen({ stats, media, actions }: { stats: Stats; media: Media; actions: Actions }) {
  // The screen has room for four cards and two engines. More than that is a design that does
  // not exist yet, so the extra ones are left off instead of running under the mini player.
  const gpus = (Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2);
  const engines = (Array.isArray(stats.engines) ? stats.engines : []).slice(0, 2);
  const threads = Math.round(reading(stats.cpuThreads));
  // One card for the CPU, one for the memory, then one per GPU: the prototype's row of four.
  const cards = [
    {
      label: "CPU",
      value: percent(stats.cpuLoad),
      detail: `${threads} ${threads === 1 ? "thread" : "threads"}`,
      history: stats.cpuHistory,
    },
    {
      label: "RAM",
      value: amount(stats.ramUsedGb),
      unit: "GB",
      detail: `of ${amount(stats.ramTotalGb)} GB`,
      history: stats.ramHistory,
    },
    ...gpus.map((gpu) => ({
      label: gpu.name,
      value: percent(gpu.load),
      detail: `${amount(gpu.usedGb)} of ${amount(gpu.totalGb)} GB · ${Math.round(reading(gpu.watts))} W`,
      history: gpu.history,
      hot: reading(gpu.load) >= HOT,
    })),
  ];
  // The buddy sits by whichever of these is working hardest right now.
  const loads = [
    reading(stats.cpuLoad),
    reading(stats.ramTotalGb) > 0 ? (reading(stats.ramUsedGb) / reading(stats.ramTotalGb)) * 100 : 0,
    ...gpus.map((gpu) => reading(gpu.load)),
  ];
  const busiest = loads.indexOf(Math.max(...loads));

  return (
    <div className="relative h-full px-7 pt-2.5">
      {/* line-height: normal, as the prototype has it, so each line sits where the picture does. */}
      <div className="leading-[normal]">
        {/* overflow-hidden here is what keeps the row, and so the whole screen, the width it is
            given: the name inside is allowed to be longer than the space. */}
        <div className="mt-1 mb-2.5 flex items-center justify-between gap-3 overflow-hidden">
          {/* min-w-0 flex-1, as the mini player does: a long PC name truncates instead of
              widening the row, and the row's own width is not driven by that name. */}
          <div className="min-w-0 flex-1 truncate text-[22px] font-extrabold tracking-[-0.5px]">
            {stats.pc}
          </div>
          <span className="shrink-0 text-[14px] font-bold tracking-[1.4px] text-sub uppercase">
            Hold 3 for the next PC
          </span>
        </div>
        <div className="grid grid-cols-4 gap-[10px]">
          {cards.map((card, index) => (
            <StatCard key={`${card.label}-${index}`} {...card} busiest={index === busiest} />
          ))}
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-[10px]">
          {engines.map((engine, index) => (
            <EngineCard key={`${engine.name}-${index}`} engine={engine} />
          ))}
        </div>
      </div>
      <MiniPlayer media={media} onToggle={() => actions.togglePlay()} />
    </div>
  );
}
