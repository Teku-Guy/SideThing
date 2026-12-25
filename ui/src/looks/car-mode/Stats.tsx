import { ProgressBar } from "../../components/ProgressBar";
import {
  amount,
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
import { enginesLine, lastSeen, moreOf, UNKNOWN } from "../../data/words";
import type { Engine, Gpu } from "../../data/types";
import type { ScreenProps } from "../registry";

interface Row {
  name: string;
  /** What the bar measures, read out by a screen reader. */
  barLabel: string;
  barShare: number;
  /** Draws the bar in the warning colour. */
  busy?: boolean;
  /** The temperature, when it is too high: it stands before the detail in the warning colour. */
  warm?: string;
  detail: string;
  value: string;
  /** A small word after the figure, such as " GB". */
  unit?: string;
}

/** Up to this many letters a name fits the narrow column. "RTX 4090" and the like get the wide one. */
const SHORT_NAME = 6;
/** The same for a figure: "21.2" with its "GB" fits the narrow column, "121.3" does not. */
const SHORT_VALUE = 4;

/** The columns, the same for every row so that all the bars line up. Whole class names, for Tailwind to find. */
function columnsFor(rows: Row[]): string {
  const longName = rows.some((row) => row.name.length > SHORT_NAME);
  const longValue = rows.some((row) => row.value.length > SHORT_VALUE);
  if (longName) return longValue ? "grid-cols-[144px_minmax(0,1fr)_164px]" : "grid-cols-[144px_minmax(0,1fr)_108px]";
  return longValue ? "grid-cols-[96px_minmax(0,1fr)_164px]" : "grid-cols-[96px_minmax(0,1fr)_108px]";
}

/** One reading: its name, a bar with a line about it, and the figure at the right. */
function StatRow({ name, barLabel, barShare, busy = false, warm, detail, value, unit, columns }: Row & { columns: string }) {
  return (
    <div
      className={`grid h-[66px] shrink-0 items-center gap-4 border-b border-rule text-[21px] font-bold ${columns}`}
    >
      <div className="min-w-0 truncate">{name}</div>
      <div className="min-w-0">
        <ProgressBar value={barShare} label={barLabel} fill={busy ? "warn" : "acc"} stat className="h-2!" />
        <div className="mt-1 truncate text-[18px] leading-[1.3] font-medium text-sub">
          {warm && <span className="font-bold text-warn">{warm}</span>}
          {detail}
        </div>
      </div>
      {/* The column holds the widest figure, so every bar ends at the same place. */}
      <div className="text-right text-[38px] leading-none font-extrabold tracking-[-0.5px] whitespace-nowrap tabular-nums">
        {value}
        {unit && <span className="text-[16px] tracking-normal text-sub">{unit}</span>}
      </div>
    </div>
  );
}

/** One engine: its name with its dot, its speed at the right, and under it the model, or that it is not running. */
function EngineRow({ engine }: { engine: Engine }) {
  return (
    <div className="min-w-0">
      <div className={`flex items-center justify-between gap-3 text-[19px] leading-[1.25] font-extrabold ${engine.running ? "" : "text-faint"}`}>
        <span className="flex min-w-0 items-center gap-[10px]">
          <span aria-hidden="true" className={`size-[10px] flex-none rounded-full ${engine.running ? "bg-acc" : "bg-off"}`} />
          <span className="min-w-0 truncate">{engine.name}</span>
        </span>
        {engine.running && <span className="shrink-0 whitespace-nowrap tabular-nums">{engineLine(engine)}</span>}
      </div>
      {/* The 20px indent lines the word up under the name, past the dot and the gap. */}
      <div className="h-[24px] truncate pl-[20px] text-[18px] leading-[24px] text-sub">{engine.running ? (engine.model ?? "") : engineLine(engine)}</div>
    </div>
  );
}

/** A GPU's line. A temperature that is too high is cut off its front, where `gpuDetail` puts it, to be drawn in the warning colour. */
function gpuLine(gpu: Gpu): Pick<Row, "warm" | "detail"> {
  const detail = gpuDetail(gpu, { withWatts: true });
  const warm = tooWarm(gpu.tempC) ? temperature(gpu) : "";
  return warm ? { warm, detail: detail.slice(warm.length) } : { detail };
}

/** The Stats screen read at a glance: four big reading rows, then the engines. */
export function Stats({ stats, staleSec }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const ram = amount(stats.ramUsedGb, stats.ramTotalGb);
  const rows: Row[] = [
    { name: "CPU", barLabel: "CPU load", barShare: loadShare(stats.cpuLoad), detail: cpuDetail(stats), value: percent(stats.cpuLoad) },
    { name: "RAM", barLabel: "RAM used", barShare: loadShare(ramPercent(stats)), detail: ramDetail(stats), value: ram, unit: ram === UNKNOWN ? undefined : " GB" },
    ...gpus.shown.map((gpu) => ({
      name: shortGpuName(gpu.name),
      barLabel: `${gpu.name} load`,
      barShare: loadShare(gpu.load),
      busy: busy(gpu.load),
      ...gpuLine(gpu),
      value: percent(gpu.load),
    })),
  ];
  const columns = columnsFor(rows);
  const hidden = [
    gpus.more > 0 ? moreOf(gpus.more, "GPU") : "",
    engines.more > 0 ? moreOf(engines.more, "engine") : "",
  ].filter(Boolean);
  const note = lastSeen(staleSec) || hidden.join(" · ");
  const noEngines = enginesLine(stats);

  return (
    <div className="flex h-full flex-col px-9 pt-2.5">
      {rows.map((row, index) => (
        <StatRow key={`${row.name}-${index}`} {...row} columns={columns} />
      ))}
      <div className="mt-4 grid shrink-0 grid-cols-2 gap-9">
        {engines.shown.map((engine, index) => (
          <EngineRow key={`${engine.name}-${index}`} engine={engine} />
        ))}
        {/* As high as an engine, so the line under it stands where it always does. */}
        {noEngines && <div className="col-span-2 h-[48px] text-[19px] leading-[1.25] font-bold text-sub">{noEngines}</div>}
      </div>
      {note && <div className="mt-2 truncate text-[18px] leading-[24px] font-semibold text-sub">{note}</div>}
    </div>
  );
}
