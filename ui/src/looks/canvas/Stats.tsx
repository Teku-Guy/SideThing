import { ProgressBar } from "../../components/ProgressBar";
import { Sparkline } from "../../components/Sparkline";
import {
  amount,
  busiest,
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
  temperature,
} from "../../data/stats";
import type { ScreenProps } from "../registry";

/** Keeps each fact on one line, so that "312 W" never leaves its W behind. */
const whole = (detail: string) => detail.split(" · ").map((fact) => fact.replaceAll(" ", "\u00a0")).join(" · ");

/** One column of the row: its name, the figure, a thin bar, and up to two lines about it. */
function Column({
  label,
  value,
  unit,
  share,
  barLabel,
  detail,
  temp = "",
  hot = false,
  busy = false,
}: {
  label: string;
  value: string;
  /** A small word after the figure, such as "GB". */
  unit?: string;
  /** How far the bar is filled, 0 to 1. */
  share: number;
  /** What the bar measures, read out by a screen reader. */
  barLabel: string;
  detail: string;
  /** The temperature `detail` begins with, drawn stronger than the rest. */
  temp?: string;
  /** Draws the bar and the temperature in the hot colours. */
  hot?: boolean;
  /** The reading with the highest load: the buddy stands on it. */
  busy?: boolean;
}) {
  return (
    <div
      data-buddy-spot={busy || undefined}
      data-buddy-at={busy ? "above" : undefined}
      data-buddy-shift={busy ? 0.8 : undefined}
      className="min-w-0"
    >
      <div className="truncate text-[14px] font-bold uppercase tracking-[1.8px] text-sub">{label}</div>
      <div className="text-[60px] font-extrabold leading-[1.1] tracking-[-1.6px] whitespace-nowrap tabular-nums">
        {value}
        {unit && <span className="text-[20px] tracking-normal text-sub">{` ${unit}`}</span>}
      </div>
      <ProgressBar value={share} label={barLabel} fill={hot ? "hot" : "fg"} className="mt-1.5 mb-2" />
      {/* Always two lines high, so the columns keep their place whatever is known. */}
      <div className="line-clamp-2 h-10 text-[15px] leading-5 text-sub">
        {temp && <span className={`font-bold ${hot ? "text-warn" : "text-fg"}`}>{temp}</span>}
        {whole(detail.slice(temp.length))}
      </div>
    </div>
  );
}

/** One engine, as a frosted pill: its name, what it is running, and how fast. The model gives way first. */
function EnginePill({ engine }: { engine: ScreenProps["stats"]["engines"][number] }) {
  const model = engine.running ? engine.model : undefined;
  return (
    <span
      className={`flex h-12 min-w-0 items-center gap-[10px] rounded-full border border-frost-line bg-frost px-[18px] text-[16px] font-bold backdrop-blur-[20px] ${
        engine.running ? "" : "text-sub"
      }`}
    >
      <span aria-hidden="true" className={`size-2 flex-none rounded-full ${engine.running ? "bg-spark" : "bg-fg/40"}`} />
      <span className="max-w-[160px] flex-none truncate">{engine.name}</span>
      {model && <span className="min-w-0 truncate font-medium text-sub">{model}</span>}
      <span className="flex-none whitespace-nowrap tabular-nums">{engineLine(engine)}</span>
    </span>
  );
}

/** The columns follow how many GPUs there are, so the row always fills the screen. */
const COLUMNS = ["grid-cols-2", "grid-cols-3", "grid-cols-4"];

/**
 * Canvas's Stats screen: the words set straight on the picture, one wide sparkline across the
 * top of it, a row of up to four readings, and one frosted pill per engine.
 */
export function Stats({ stats }: ScreenProps) {
  const { shown: gpus, more: moreGpus } = gpusToShow(stats);
  const { shown: engines, more: moreEngines } = enginesToShow(stats);
  const busy = busiest(stats);
  // The picture is the first card's history, or the CPU's on a machine without one, and the
  // heading says which: "Desktop · GPU 0, last minute".
  const firstGpu = gpus[0];
  const drawn = firstGpu ? shortGpuName(firstGpu.name) : "CPU";
  const heading = `${[stats.pc, drawn].filter(Boolean).join(" · ")}, last minute`;

  return (
    <div className="relative flex h-full flex-col justify-end px-8 leading-[normal]">
      {/* The history, stretched edge to edge across the picture. */}
      <div className="absolute inset-x-0 top-9 opacity-90">
        <Sparkline history={firstGpu ? firstGpu.history : stats.cpuHistory} fill="spark" className="block h-[136px] w-full" />
      </div>
      <div className="absolute inset-x-8 top-2.5 flex justify-between gap-6 text-[14px] font-bold uppercase tracking-[1.8px] text-sub">
        <span className="min-w-0 truncate">{heading}</span>
        {moreGpus > 0 && <span className="flex-none">{`+${moreGpus} more ${moreGpus === 1 ? "GPU" : "GPUs"}`}</span>}
      </div>
      <div className={`relative grid gap-[22px] ${COLUMNS[gpus.length] ?? "grid-cols-4"}`}>
        <Column
          label="CPU"
          value={percent(stats.cpuLoad)}
          share={loadShare(stats.cpuLoad)}
          barLabel="CPU load"
          detail={cpuDetail(stats)}
          busy={busy === 0}
        />
        <Column
          label="RAM"
          value={amount(stats.ramUsedGb)}
          unit="GB"
          share={loadShare(ramPercent(stats))}
          barLabel="RAM used"
          detail={ramDetail(stats)}
          busy={busy === 1}
        />
        {gpus.map((gpu, index) => (
          <Column
            key={`${gpu.name}-${index}`}
            label={shortGpuName(gpu.name)}
            value={percent(gpu.load)}
            share={loadShare(gpu.load)}
            barLabel={`${gpu.name} load`}
            detail={gpuDetail(gpu, { withWatts: true })}
            temp={temperature(gpu)}
            hot={isHot(gpu)}
            busy={busy === index + 2}
          />
        ))}
      </div>
      <div className="relative mt-3.5 mb-[22px] flex h-12 items-center gap-[10px]">
        {engines.map((engine, index) => (
          <EnginePill key={`${engine.name}-${index}`} engine={engine} />
        ))}
        {moreEngines > 0 && <span className="flex-none pl-1 text-[16px] font-bold text-sub">{`+${moreEngines} more`}</span>}
      </div>
    </div>
  );
}
