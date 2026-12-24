import { ProgressBar } from "../../components/ProgressBar";
import {
  amount,
  cpuDetail,
  engineLine,
  enginesToShow,
  gpuDetail,
  gpusToShow,
  isHot,
  loadShare,
  percent,
  ramDetail,
  ramPercent,
  shortGpuName,
} from "../../data/stats";
import type { Engine } from "../../data/types";
import type { ScreenProps } from "../registry";

interface Row {
  name: string;
  /** What the bar measures, read out by a screen reader. */
  barLabel: string;
  barShare: number;
  /** Draws the bar and the figure in the warning colour. */
  hot?: boolean;
  detail: string;
  value: string;
  /** A small word after the figure, such as " GB". */
  unit?: string;
}

/** One reading: its name, a bar with a line about it, and the figure at the right. */
function StatRow({ name, barLabel, barShare, hot = false, detail, value, unit }: Row) {
  return (
    <div className="grid h-[74px] shrink-0 grid-cols-[128px_minmax(0,1fr)_minmax(140px,auto)] items-center gap-4 border-b border-rule text-[23px] font-bold">
      <div className="min-w-0 truncate">{name}</div>
      <div className="min-w-0">
        <ProgressBar value={barShare} label={barLabel} fill={hot ? "warn" : "acc"} stat className="h-[10px]!" />
        <div className="mt-[6px] truncate text-[18px] leading-[1.3] font-medium text-sub">{detail}</div>
      </div>
      {/* The figure is short and never cut: the bar column beside it is what gives way. */}
      <div className={`text-right text-[44px] leading-none font-extrabold tracking-[-0.5px] whitespace-nowrap tabular-nums ${hot ? "text-warn" : ""}`}>
        {value}
        {unit && <span className="text-[20px] tracking-normal text-sub">{unit}</span>}
      </div>
    </div>
  );
}

/** One engine: its name with its dot, what it is doing now, and what it is running. */
function EngineRow({ engine }: { engine: Engine }) {
  return (
    <div className="min-w-0">
      <div className={`flex items-center justify-between gap-3 text-[21px] leading-[1.25] font-extrabold ${engine.running ? "" : "text-sub"}`}>
        <span className="flex min-w-0 items-center gap-[10px]">
          <span aria-hidden="true" className={`size-[10px] flex-none rounded-full ${engine.running ? "bg-acc" : "bg-off"}`} />
          <span className="min-w-0 truncate">{engine.name}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap tabular-nums">{engineLine(engine)}</span>
      </div>
      {/* The 20px indent lines the word up under the name, past the dot and the gap. */}
      <div className="h-[24px] truncate pl-[20px] text-[18px] leading-[24px] text-sub">{engine.running ? (engine.model ?? "") : ""}</div>
    </div>
  );
}

/** The Stats screen read at a glance: four big reading rows, then the engines. */
export function Stats({ stats }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const ram = amount(stats.ramUsedGb, stats.ramTotalGb);
  const rows: Row[] = [
    { name: "CPU", barLabel: "CPU load", barShare: loadShare(stats.cpuLoad), detail: cpuDetail(stats), value: percent(stats.cpuLoad) },
    { name: "RAM", barLabel: "RAM used", barShare: loadShare(ramPercent(stats)), detail: ramDetail(stats), value: ram, unit: " GB" },
    ...gpus.shown.map((gpu) => ({
      name: shortGpuName(gpu.name),
      barLabel: `${gpu.name} load`,
      barShare: loadShare(gpu.load),
      hot: isHot(gpu),
      detail: gpuDetail(gpu, { withWatts: true }),
      value: percent(gpu.load),
    })),
  ];
  const hidden = [
    gpus.more > 0 ? `+${gpus.more} more GPU${gpus.more === 1 ? "" : "s"}` : "",
    engines.more > 0 ? `+${engines.more} more engine${engines.more === 1 ? "" : "s"}` : "",
  ].filter(Boolean);

  return (
    <div className="flex h-full flex-col px-9 pt-2">
      {rows.map((row, index) => (
        <StatRow key={`${row.name}-${index}`} {...row} />
      ))}
      <div className="mt-4 grid shrink-0 grid-cols-2 gap-9">
        {engines.shown.map((engine, index) => (
          <EngineRow key={`${engine.name}-${index}`} engine={engine} />
        ))}
      </div>
      {hidden.length > 0 && <div className="mt-2 truncate text-[18px] leading-[24px] font-semibold text-sub">{hidden.join(" · ")}</div>}
    </div>
  );
}
