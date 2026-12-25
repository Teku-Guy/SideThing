import { ProgressBar } from "../../components/ProgressBar";
import { Sparkline } from "../../components/Sparkline";
import {
  amount,
  busiest,
  busy,
  cpuDetail,
  engineLine,
  enginesToShow,
  gpuDetail,
  gpusToShow,
  loadShare,
  percent,
  ramDetail,
  ramPercent,
  shortGpuName,
  temperature,
  tooWarm,
} from "../../data/stats";
import type { Gpu } from "../../data/types";
import { enginesLine, lastSeen, moreOf, UNKNOWN } from "../../data/words";
import type { ScreenProps } from "../registry";

/**
 * The two lines under a GPU's figure: "71° · 312 W", then "21.4 of 24 GB". All three facts are too
 * wide for one line of a column. A line with nothing known gives its place to the other.
 */
function gpuLines(gpu: Gpu): string[] {
  const memory = gpuDetail({ ...gpu, tempC: undefined });
  const power = gpuDetail({ ...gpu, usedGb: undefined, totalGb: undefined }, { withWatts: true });
  const lines = [power, memory].filter((line) => line !== UNKNOWN);
  return lines.length > 0 ? lines : [UNKNOWN];
}

/** One column of the row: its name, the figure, a thin bar, and one or two lines about it. */
function Column({
  label,
  value,
  unit,
  share,
  barLabel,
  lines,
  temp = "",
  warm = false,
  full = false,
  buddy = false,
}: {
  label: string;
  value: string;
  /** A small word after the figure, such as "GB". Left out when the figure is not known. */
  unit?: string;
  /** How far the bar is filled, 0 to 1. */
  share: number;
  /** What the bar measures, read out by a screen reader. */
  barLabel: string;
  /** One or two lines under the bar. */
  lines: string[];
  /** The temperature the first line begins with, drawn stronger than the rest. */
  temp?: string;
  /** The temperature is too high: it takes the warning colour. */
  warm?: boolean;
  /** The load is high: the bar turns amber. Busy is not hot, so the temperature stays as it is. */
  full?: boolean;
  /** The reading with the highest load: the buddy stands on it. */
  buddy?: boolean;
}) {
  return (
    <div
      data-buddy-spot={buddy || undefined}
      data-buddy-at={buddy ? "above" : undefined}
      data-buddy-shift={buddy ? 0.8 : undefined}
      className="min-w-0"
    >
      <div className="truncate text-[14px] font-bold uppercase tracking-[1.8px] text-sub">{label}</div>
      <div className="text-[60px] font-extrabold leading-[1.1] tracking-[-1.6px] whitespace-nowrap tabular-nums">
        {value}
        {unit && value !== UNKNOWN && <span className="text-[20px] tracking-normal text-sub">{` ${unit}`}</span>}
      </div>
      <ProgressBar value={share} label={barLabel} fill={full ? "hot" : "fg"} className="mt-1.5 mb-2" />
      {/* Always two lines high, so the columns keep their place whatever is known. */}
      <div className="h-10 text-[15px] leading-5 text-sub">
        {lines.map((line, row) => {
          const strong = row === 0 ? temp : "";
          return (
            <div key={row} className="truncate">
              {strong && <span className={`font-bold ${warm ? "text-warn" : "text-fg"}`}>{strong}</span>}
              {line.slice(strong.length)}
            </div>
          );
        })}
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
export function Stats({ stats, staleSec }: ScreenProps) {
  const { shown: gpus, more: moreGpus } = gpusToShow(stats);
  const { shown: engines, more: moreEngines } = enginesToShow(stats);
  const top = busiest(stats);
  // The picture is the first card's history, or the CPU's on a machine without one, and the
  // heading says which: "Desktop · GPU 0 load". How far back it goes is not known, so it is not said.
  const firstGpu = gpus[0];
  const drawn = firstGpu ? shortGpuName(firstGpu.name) : "CPU";
  const note = lastSeen(staleSec) || (moreGpus > 0 ? moreOf(moreGpus, "GPU") : "");
  const noEngines = enginesLine(stats);
  const heading = `${[stats.pc, drawn].filter(Boolean).join(" · ")} load`;

  return (
    <div className="relative flex h-full flex-col justify-end px-8 leading-[normal]">
      {/* The history, stretched edge to edge across the picture. */}
      <div className="absolute inset-x-0 top-9 opacity-90">
        <Sparkline history={firstGpu ? firstGpu.history : stats.cpuHistory} fill="spark" className="block h-[136px] w-full" />
      </div>
      <div className="absolute inset-x-8 top-2.5 flex justify-between gap-6 text-[14px] font-bold uppercase tracking-[1.8px] text-sub">
        <span className="min-w-0 truncate">{heading}</span>
        {note && <span className="flex-none normal-case tracking-normal">{note}</span>}
      </div>
      <div className={`relative grid gap-[22px] ${COLUMNS[gpus.length] ?? "grid-cols-4"}`}>
        <Column
          label="CPU"
          value={percent(stats.cpuLoad)}
          share={loadShare(stats.cpuLoad)}
          barLabel="CPU load"
          lines={[cpuDetail(stats)]}
          buddy={top === 0}
        />
        <Column
          label="RAM"
          value={amount(stats.ramUsedGb)}
          unit="GB"
          share={loadShare(ramPercent(stats))}
          barLabel="RAM used"
          lines={[ramDetail(stats)]}
          buddy={top === 1}
        />
        {gpus.map((gpu, index) => (
          <Column
            key={`${gpu.name}-${index}`}
            label={shortGpuName(gpu.name)}
            value={percent(gpu.load)}
            share={loadShare(gpu.load)}
            barLabel={`${gpu.name} load`}
            lines={gpuLines(gpu)}
            temp={temperature(gpu)}
            warm={tooWarm(gpu.tempC)}
            full={busy(gpu.load)}
            buddy={top === index + 2}
          />
        ))}
      </div>
      <div className="relative mt-3.5 mb-[22px] flex h-12 items-center gap-[10px]">
        {engines.map((engine, index) => (
          <EnginePill key={`${engine.name}-${index}`} engine={engine} />
        ))}
        {noEngines && <span className="flex h-12 items-center rounded-full border border-frost-line bg-frost px-[18px] text-[16px] font-bold text-sub backdrop-blur-[20px]">{noEngines}</span>}
        {moreEngines > 0 && <span className="flex-none pl-1 text-[16px] font-bold text-sub">{moreOf(moreEngines, "engine")}</span>}
      </div>
    </div>
  );
}
