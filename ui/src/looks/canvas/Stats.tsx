import { ProgressBar } from "../../components/ProgressBar";
import { Sparkline } from "../../components/Sparkline";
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

/** How hard a GPU has to work before its bar is drawn in the hot colour. */
const HOT = 85;

/** One column of the row: its name, the figure, a thin bar, and one line about it. */
function Column({
  label,
  value,
  unit,
  share,
  barLabel,
  detail,
  hot = false,
  busiest = false,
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
  /** Draws the bar in the hot colour, for a reading that is this high. */
  hot?: boolean;
  /** The reading with the highest load: the buddy stands on it. */
  busiest?: boolean;
}) {
  return (
    <div
      data-buddy-spot={busiest || undefined}
      data-buddy-at={busiest ? "above" : undefined}
      data-buddy-shift={busiest ? 0.8 : undefined}
      className="min-w-0"
    >
      <div className="truncate text-[14px] font-bold uppercase tracking-[1.8px] text-sub">{label}</div>
      <div className="truncate text-[44px] font-extrabold leading-[1.1] tracking-[-1.6px] tabular-nums">
        {value}
        {unit && <span className="text-[17px] tracking-normal text-fg/70">{` ${unit}`}</span>}
      </div>
      <ProgressBar value={share} label={barLabel} fill={hot ? "hot" : "fg"} className="mt-2 mb-[7px]" />
      <div className="truncate text-[14px] text-fg/70">{detail}</div>
    </div>
  );
}

/** One engine, as a frosted pill: its name, what it is running, and how fast. */
function EnginePill({ engine }: { engine: ScreenProps["stats"]["engines"][number] }) {
  const rate = engine.tokensPerSec;
  return (
    <span
      className={`flex h-12 flex-none items-center gap-[10px] rounded-full border border-frost-line bg-frost px-[18px] text-[16px] font-bold backdrop-blur-[20px] ${
        engine.running ? "" : "opacity-60"
      }`}
    >
      <span
        aria-hidden="true"
        className={`size-2 flex-none rounded-full ${engine.running ? "bg-spark" : "bg-fg/40"}`}
      />
      <span className="min-w-0 truncate">{engine.name}</span>
      <span className="min-w-0 truncate font-medium text-sub">
        {engine.running ? (engine.model ?? "") : "not running"}
      </span>
      {engine.running && rate !== undefined && Number.isFinite(rate) && (
        <span className="whitespace-nowrap tabular-nums">{`${amount(rate)} tok/s`}</span>
      )}
    </span>
  );
}

/**
 * Canvas's Stats screen: the words set straight on the picture, one wide sparkline across the
 * top of it, a row of four readings, and one frosted pill per engine.
 */
export function Stats({ stats }: ScreenProps) {
  // The screen has room for four columns and two engines. More than that is a layout that does
  // not exist yet, so the extra ones are left off rather than run over the edge of the screen.
  const gpus = (Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2);
  const engines = (Array.isArray(stats.engines) ? stats.engines : []).slice(0, 2);
  const threads = Math.round(reading(stats.cpuThreads));
  const ramShare = reading(stats.ramTotalGb) > 0 ? reading(stats.ramUsedGb) / reading(stats.ramTotalGb) : 0;
  // The highest load right now, in the order the columns are drawn: CPU, RAM, then the GPUs.
  const loads = [reading(stats.cpuLoad) / 100, ramShare, ...gpus.map((gpu) => reading(gpu.load) / 100)];
  const busiest = loads.indexOf(Math.max(...loads));
  // The picture is named after the machine and the graphics card whose history is drawn:
  // "Desktop · GPU 0, last minute". A machine with no card in the data says only its name.
  const firstGpu = gpus[0];
  const heading = `${stats.pc}${firstGpu ? ` · ${firstGpu.name}` : ""}, last minute`;

  return (
    <div className="relative flex h-full flex-col justify-end px-8 leading-[normal]">
      {/* The history of the whole screen, stretched edge to edge across the picture. */}
      <div className="absolute inset-x-0 top-5 opacity-90">
        <Sparkline history={stats.cpuHistory} fill="spark" className="block h-[150px] w-full" />
      </div>
      <div className="absolute left-8 top-2.5 truncate text-[14px] font-bold uppercase tracking-[1.8px] text-sub">
        {heading}
      </div>
      <div className="relative grid grid-cols-4 gap-[22px]">
        <Column
          label="CPU"
          value={percent(stats.cpuLoad)}
          share={reading(stats.cpuLoad) / 100}
          barLabel="CPU load"
          detail={`${threads} ${threads === 1 ? "thread" : "threads"}`}
          busiest={busiest === 0}
        />
        <Column
          label="RAM"
          value={amount(stats.ramUsedGb)}
          unit="GB"
          share={ramShare}
          barLabel="RAM used"
          detail={`of ${amount(stats.ramTotalGb)} GB`}
          busiest={busiest === 1}
        />
        {gpus.map((gpu, index) => (
          <Column
            key={`${gpu.name}-${index}`}
            label={gpu.name}
            value={percent(gpu.load)}
            share={reading(gpu.load) / 100}
            barLabel={`${gpu.name} load`}
            detail={`${amount(gpu.usedGb)} of ${amount(gpu.totalGb)} GB · ${Math.round(reading(gpu.watts))} W${
              // Canvas also shows how hot the GPU is, when the machine says.
              gpu.tempC !== undefined && Number.isFinite(gpu.tempC) ? ` · ${Math.round(gpu.tempC)}°` : ""
            }`}
            hot={reading(gpu.load) >= HOT}
            busiest={busiest === index + 2}
          />
        ))}
      </div>
      <div className="relative mt-5 mb-[22px] flex gap-[10px]">
        {engines.map((engine, index) => (
          <EnginePill key={`${engine.name}-${index}`} engine={engine} />
        ))}
      </div>
    </div>
  );
}
