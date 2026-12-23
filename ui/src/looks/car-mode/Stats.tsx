import { ProgressBar } from "../../components/ProgressBar";
import type { Engine } from "../../data/types";
import type { ScreenProps } from "../registry";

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

/** A share of the whole, clamped, for a bar. An unknown part or whole reads as 0. */
function share(part: number | undefined, whole: number | undefined): number {
  return whole !== undefined && whole > 0 ? Math.max(0, Math.min(1, reading(part) / whole)) : 0;
}

/** How hard a GPU has to work before its bar is drawn in the warning colour. */
const HOT = 85;

/** One reading: its name, a bar with a line about it, and the figure at the right. */
function StatRow({
  name,
  barLabel,
  barShare,
  hot = false,
  detail,
  value,
  unit,
}: {
  name: string;
  /** What the bar measures, read out by a screen reader. */
  barLabel: string;
  barShare: number;
  /** Draws the bar in the warning colour, for a reading that is this high. */
  hot?: boolean;
  detail: string;
  value: string;
  /** A small word after the figure, such as " GB". */
  unit?: string;
}) {
  return (
    <div className="grid h-[62px] shrink-0 grid-cols-[92px_minmax(0,1fr)_104px] items-center gap-5 border-b border-rule text-[21px] font-bold">
      <div className="min-w-0 truncate">{name}</div>
      <div className="min-w-0">
        <ProgressBar value={barShare} label={barLabel} fill={hot ? "warn" : "acc"} stat />
        <div className="mt-[7px] truncate text-[15px] font-medium text-sub">{detail}</div>
      </div>
      {/* The figure is short and never cut: the bar column beside it is what gives way. */}
      <div className="text-right text-[30px] font-extrabold tracking-[-0.5px] whitespace-nowrap tabular-nums">
        {value}
        {unit && <span className="text-[16px] tracking-normal text-sub">{unit}</span>}
      </div>
    </div>
  );
}

/** One engine: its name with its dot, what it is doing now, and what it is running. */
function EngineRow({ engine }: { engine: Engine }) {
  const rate = engine.tokensPerSec;
  const value = !engine.running
    ? ""
    : rate !== undefined && Number.isFinite(rate)
      ? `${amount(rate)} tok/s`
      : "Running";
  return (
    <div className={`min-w-0 ${engine.running ? "" : "text-faint"}`}>
      {/* line-height: normal, as the prototype has it, so the line about it sits where it does. */}
      <div className="flex items-center justify-between gap-3 text-[19px] leading-[normal] font-extrabold">
        <span className="flex min-w-0 items-center gap-[10px]">
          <span
            aria-hidden="true"
            className={`size-[9px] flex-none rounded-full ${engine.running ? "bg-acc" : "bg-off"}`}
          />
          <span className="min-w-0 truncate">{engine.name}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap tabular-nums">{value}</span>
      </div>
      {/* The 19px indent lines the word up under the name, past the dot and the gap. */}
      <div className="mt-[3px] truncate pl-[19px] text-[15px] text-sub">
        {engine.running ? (engine.model ?? "") : "Not running"}
      </div>
    </div>
  );
}

/** The Stats screen read at a glance: four big reading rows, then the two engines. */
export function Stats({ stats }: ScreenProps) {
  // The screen has room for two GPUs and two engines. More than that is a design that does
  // not exist yet, so the extra ones are left off instead of running past the bottom.
  const gpus = (Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2);
  const engines = (Array.isArray(stats.engines) ? stats.engines : []).slice(0, 2);
  const threads = Math.round(reading(stats.cpuThreads));
  const rows: {
    name: string;
    barLabel: string;
    barShare: number;
    hot?: boolean;
    detail: string;
    value: string;
    unit?: string;
  }[] = [
    {
      name: "CPU",
      barLabel: "CPU load",
      barShare: share(stats.cpuLoad, 100),
      detail: `${threads} ${threads === 1 ? "thread" : "threads"}`,
      value: percent(stats.cpuLoad),
    },
    {
      name: "RAM",
      barLabel: "RAM used",
      barShare: share(stats.ramUsedGb, stats.ramTotalGb),
      detail: `of ${amount(stats.ramTotalGb)} GB`,
      value: amount(stats.ramUsedGb),
      unit: " GB",
    },
    ...gpus.map((gpu) => ({
      name: gpu.name,
      barLabel: `${gpu.name} load`,
      barShare: share(gpu.load, 100),
      hot: reading(gpu.load) >= HOT,
      detail: [
        `${amount(gpu.usedGb)} of ${amount(gpu.totalGb)} GB`,
        `${Math.round(reading(gpu.watts))} W`,
        ...(gpu.tempC !== undefined && Number.isFinite(gpu.tempC) ? [`${Math.round(reading(gpu.tempC))}°`] : []),
      ].join(" · "),
      value: percent(gpu.load),
    })),
  ];

  return (
    <div className="flex h-full shrink-0 flex-col px-9 pt-3.5">
      {rows.map((row, index) => (
        <StatRow key={`${row.name}-${index}`} {...row} />
      ))}
      <div className="mt-[18px] grid shrink-0 grid-cols-2 gap-9">
        {engines.map((engine, index) => (
          <EngineRow key={`${engine.name}-${index}`} engine={engine} />
        ))}
      </div>
    </div>
  );
}
