import { ProgressBar } from "../../components/ProgressBar";
import type { Engine, Media, Stats as StatsData } from "../../data/types";
import type { Actions } from "../../state/actions";

/** A reading that is missing or not a number reads as 0, so the screen never prints NaN. */
function reading(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : 0;
}

/** A reading written with one decimal and no trailing zero: "21.2", "32", "42.6". */
function amount(value: number | undefined): string {
  return String(Math.round(reading(value) * 10) / 10);
}

/** A load written as a whole number, so the look can set the % sign smaller beside it. */
function whole(value: number | undefined): string {
  return String(Math.round(reading(value)));
}

/** How hard a GPU has to work before its figure and its bar turn to the warning colour. */
const HOT = 85;

/** One column of the row: a name, a big figure, a hairline bar, and one line about it. */
interface Gauge {
  label: string;
  /** The big figure on its own, without the small sign after it. */
  value: string;
  /** The sign after the figure, smaller and dim, such as the "%" on a load. */
  unit?: string;
  /** 0 to 1, for the bar under the figure. */
  share: number;
  /** What the bar measures, read out by a screen reader. */
  barLabel: string;
  detail: string;
  /** Draws the figure and the bar in the warning colour, for a reading this high. */
  hot?: boolean;
}

/** One column of the row of readings. Mono fills nothing: type, a bar, and space. */
function GaugeColumn({ gauge, busiest }: { gauge: Gauge; busiest: boolean }) {
  return (
    <div className="min-w-0 overflow-hidden" data-buddy-spot={busiest || undefined} data-buddy-at="above" data-buddy-shift={0.7}>
      <div className="truncate text-[14px] font-semibold tracking-[1.8px] text-sub uppercase">
        {gauge.label}
      </div>
      <div
        className={`truncate text-[58px] leading-[1.15] font-light tracking-[-2.5px] tabular-nums ${
          gauge.hot ? "text-warn" : ""
        }`}
      >
        {gauge.value}
        {gauge.unit && <span className="text-[24px] tracking-normal text-sub">{gauge.unit}</span>}
      </div>
      <ProgressBar
        value={gauge.share}
        label={gauge.barLabel}
        hairline
        fill={gauge.hot ? "warn" : "fg"}
        className="mt-2 mb-[10px]"
      />
      <div className="truncate text-[14px] text-sub">{gauge.detail}</div>
    </div>
  );
}

/** One engine, in a line of its own: its name, what it is running, and its rate on the right. */
function EngineLine({ engine }: { engine: Engine }) {
  const rate = engine.tokensPerSec;
  // An engine that is running but says nothing about a rate is still doing something.
  const value = !engine.running
    ? ""
    : rate !== undefined && Number.isFinite(rate)
      ? `${amount(rate)} tok/s`
      : "Running";
  return (
    <div
      className={`flex justify-between gap-x-2 text-[17px] font-medium ${
        engine.running ? "" : "text-sub"
      }`}
    >
      {/* The name and what it runs give way first; the rate beside them is always read whole. */}
      <span className="min-w-0 truncate">
        {engine.name}{" "}
        <span className="ml-2 text-sub">{engine.running ? (engine.model ?? "") : "off"}</span>
      </span>
      <span className="shrink-0 whitespace-nowrap tabular-nums">{value}</span>
    </div>
  );
}

/**
 * Mono's Stats screen: four readings in a row, then the engines under a hairline.
 * The row of readings sits between two spacers, as the slice has it, so it holds the middle.
 */
export function Stats({ stats, media: _media, actions: _actions }: { stats: StatsData; media: Media; actions: Actions }) {
  // The screen has room for four columns and two engines. More than that is a layout that does
  // not exist yet, so the extra ones are left off rather than run past the edge of the screen.
  const gpus = (Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2);
  const engines = (Array.isArray(stats.engines) ? stats.engines : []).slice(0, 2);
  const threads = Math.round(reading(stats.cpuThreads));
  const gauges: Gauge[] = [
    {
      label: "CPU",
      value: whole(stats.cpuLoad),
      unit: "%",
      share: reading(stats.cpuLoad) / 100,
      barLabel: "CPU load",
      detail: `${threads} ${threads === 1 ? "thread" : "threads"}`,
    },
    {
      label: "RAM",
      value: amount(stats.ramUsedGb),
      // No memory at all to share out of is not a reading, so the bar stays empty.
      share: reading(stats.ramTotalGb) > 0 ? reading(stats.ramUsedGb) / reading(stats.ramTotalGb) : 0,
      barLabel: "Memory used",
      detail: `of ${amount(stats.ramTotalGb)} GB`,
    },
    ...gpus.map((gpu) => ({
      label: gpu.name,
      value: whole(gpu.load),
      unit: "%",
      share: reading(gpu.load) / 100,
      barLabel: `${gpu.name} load`,
      detail: `${amount(gpu.usedGb)} of ${amount(gpu.totalGb)} GB`,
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
    <div className="flex h-full flex-col px-12">
      <div className="flex-1" />
      <div className="grid grid-cols-4 gap-[28px]">
        {gauges.map((gauge, index) => (
          <GaugeColumn key={`${gauge.label}-${index}`} gauge={gauge} busiest={index === busiest} />
        ))}
      </div>
      <div className="flex-1" />
      <div className="grid grid-cols-2 gap-[28px] border-t border-rule pt-[18px] pb-[22px]">
        {engines.map((engine, index) => (
          <EngineLine key={`${engine.name}-${index}`} engine={engine} />
        ))}
      </div>
    </div>
  );
}
