import type { Media, Stats as StatsData } from "../../data/types";
import type { Actions } from "../../state/actions";

/** A reading that is missing or not a number reads as 0, so the screen never prints NaN. */
function reading(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : 0;
}

/** A value written with one decimal and no trailing zero: "21.2", "32", "42.6". */
function amount(value: number | undefined): string {
  return String(Math.round(reading(value) * 10) / 10);
}

/** A load written as a whole percent: "23%". */
function percent(value: number | undefined): string {
  return `${Math.round(reading(value))}%`;
}

/** How hard a gauge has to work before its arc turns from the gauge colour to the hot one. */
const HOT = 85;

/** The half circle the prototype draws, and its length (π × the 68 radius). */
const ARC_PATH = "M12 84A68 68 0 0 1 148 84";
const ARC_LENGTH = Math.PI * 68;

/**
 * One half-circle gauge: the track, the arc swept to the share, the reading sitting on
 * the track's line, and the label and detail under it. The arc's length depends on the
 * reading, so it is built here, in the component, not in a token.
 */
function Gauge({
  value,
  share,
  hot,
  label,
  detail,
  busiest,
}: {
  /** The big number over the arc's foot: "23%", "21.2". */
  value: string;
  /** How far round the arc has gone, 0 to 1. */
  share: number;
  /** Draws the arc in the hot colour, for a reading this high. */
  hot: boolean;
  label: string;
  detail: string;
  /** The buddy sits on the card that is working hardest. */
  busiest: boolean;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(reading(share) * 100)));
  return (
    <div className="min-w-0 text-center" data-buddy-spot={busiest || undefined} data-buddy-at="above">
      <div className="relative mx-auto h-[92px] w-[160px]">
        <svg width="160" height="92" viewBox="0 0 160 92" aria-hidden="true">
          <path d={ARC_PATH} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-rule" />
          <path
            d={ARC_PATH}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${(pct / 100) * ARC_LENGTH} 214`}
            className={hot ? "stroke-hot" : "stroke-gauge"}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-[30px] font-extrabold tracking-[-1px] tabular-nums">
          {value}
        </div>
      </div>
      <div className="mt-[10px] truncate text-[16px] font-bold">{label}</div>
      <div className="truncate text-[14px] text-sub">{detail}</div>
    </div>
  );
}

/** One engine: its name with a dot, its rate opposite, and the model or a plain "Not running". */
function EngineRow({ engine }: { engine: StatsData["engines"][number] }) {
  const rate = engine.tokensPerSec;
  // Running with no rate known reads as "Running"; not running has no rate at all.
  const value = !engine.running
    ? ""
    : rate !== undefined && Number.isFinite(rate)
      ? `${amount(rate)} tok/s`
      : "Running";
  return (
    <div className={`min-w-0 ${engine.running ? "" : "text-faint"}`}>
      <div className="flex justify-between gap-3 text-[18px] font-extrabold">
        <span className="flex min-w-0 items-center gap-[10px]">
          <i aria-hidden="true" className={`size-[9px] flex-none rounded-full ${engine.running ? "bg-acc" : "bg-line"}`} />
          <span className="min-w-0 truncate">{engine.name}</span>
        </span>
        {/* The value is short and never cut: the name beside it is what gives way. */}
        <span className="shrink-0 whitespace-nowrap tabular-nums">{value}</span>
      </div>
      <div className="mt-[3px] truncate pl-[19px] text-[15px] text-sub">
        {engine.running ? (engine.model ?? "") : "Not running"}
      </div>
    </div>
  );
}

/**
 * Vinyl's Stats screen: a row of four half-circle gauges, and under a rule the two
 * engines, each with its rate and what it is running. No controls, as the slice has none.
 */
export function Stats({
  stats,
  media: _media,
  actions: _actions,
}: {
  stats: StatsData;
  media: Media;
  actions: Actions;
}) {
  // The screen has room for four gauges and two engines; more than that is a layout
  // that does not exist yet, so the extra ones are left off rather than spill.
  const gpus = (Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2);
  const engines = (Array.isArray(stats.engines) ? stats.engines : []).slice(0, 2);
  const threads = Math.round(reading(stats.cpuThreads));
  const ramShare =
    reading(stats.ramTotalGb) > 0 ? Math.max(0, Math.min(1, reading(stats.ramUsedGb) / reading(stats.ramTotalGb))) : 0;
  // The CPU, the memory, then one gauge per GPU: the prototype's row of four.
  const gauges = [
    {
      label: "CPU",
      value: percent(stats.cpuLoad),
      share: reading(stats.cpuLoad) / 100,
      hot: false,
      detail: `${threads} ${threads === 1 ? "thread" : "threads"}`,
    },
    {
      label: "RAM",
      value: amount(stats.ramUsedGb),
      share: ramShare,
      hot: false,
      detail: `of ${amount(stats.ramTotalGb)} GB`,
    },
    ...gpus.map((gpu) => ({
      label: gpu.name,
      value: percent(gpu.load),
      share: reading(gpu.load) / 100,
      hot: reading(gpu.load) >= HOT,
      detail: `${amount(gpu.usedGb)} of ${amount(gpu.totalGb)} GB · ${Math.round(reading(gpu.watts))} W`,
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
    <div className="flex h-full flex-col justify-center px-9 pt-2">
      {/* line-height: normal, as the prototype has it, so each line sits where the picture does. */}
      <div className="leading-[normal]">
        <div className="grid grid-cols-4 gap-2">
          {gauges.map((gauge, index) => (
            <Gauge key={`${gauge.label}-${index}`} {...gauge} busiest={index === busiest} />
          ))}
        </div>
        <div className="mt-[30px] grid grid-cols-2 gap-9 border-t border-rule pt-[18px]">
          {engines.map((engine, index) => (
            <EngineRow key={`${engine.name}-${index}`} engine={engine} />
          ))}
        </div>
      </div>
    </div>
  );
}
