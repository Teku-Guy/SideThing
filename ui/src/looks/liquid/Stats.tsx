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

/** A load as the whole share of a ring, 0 to 1: 23 -> 0.23. The figure and its ring agree. */
function share(value: number): number {
  return Math.max(0, Math.min(1, Math.round(reading(value)) / 100));
}

/** How hard a gauge has to work before its arc takes the warm end. */
const HOT = 85;

/** The length of a whole ring of this radius, as the prototype draws it. */
const RING = 2 * Math.PI * 47.5;

/**
 * One gauge: a ring of glass with the figure in the middle, a name under it and one line about it.
 * The arc is a share of the ring, so it is built here from the reading; the colours it uses are
 * the look's tokens.
 */
function Gauge({
  gradientId,
  arc,
  value,
  label,
  detail,
  busiest,
}: {
  gradientId: string;
  /** How far the arc has gone, 0 to 1. */
  arc: number;
  value: string;
  label: string;
  detail: string;
  /** The gauge with the highest load: the buddy stands on it. */
  busiest: boolean;
}) {
  const hot = arc * 100 >= HOT;
  return (
    <div
      data-buddy-spot={busiest || undefined}
      data-buddy-at={busiest ? "above" : undefined}
      className="lg min-w-0 rounded-look px-2 pt-4 pb-3.5 text-center"
    >
      <div className="relative mx-auto size-[104px]">
        <svg width="104" height="104" aria-hidden="true" className="block -rotate-90">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: "var(--st-gauge-sweep)" }} />
              <stop offset="1" style={{ stopColor: hot ? "var(--st-gauge-sweep-hot)" : "var(--st-gauge-sweep)" }} />
            </linearGradient>
          </defs>
          <circle
            cx="52"
            cy="52"
            r="47.5"
            fill="none"
            strokeWidth="9"
            style={{ stroke: "var(--st-gauge-track)" }}
          />
          {arc > 0 && (
            <circle
              cx="52"
              cy="52"
              r="47.5"
              fill="none"
              strokeWidth="9"
              strokeLinecap="round"
              stroke={`url(#${gradientId})`}
              strokeDasharray={`${RING * arc} ${RING}`}
            />
          )}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <div className="text-[24px] font-bold tracking-[-0.6px] tabular-nums">{value}</div>
        </div>
      </div>
      <div className="mt-2.5 truncate text-[17px] font-bold">{label}</div>
      <div className="truncate text-[14px] text-caption">{detail}</div>
    </div>
  );
}

/**
 * One engine on a bar of glass: its name, what it is running, and what it is doing now.
 * An engine that is not running is dimmed and says so in words.
 */
function EngineBar({ engine }: { engine: Engine }) {
  const rate = engine.tokensPerSec;
  const value = !engine.running
    ? ""
    : rate !== undefined && Number.isFinite(rate)
      ? `${amount(rate)} tok/s`
      : "Running";
  return (
    <div
      className={`lg flex h-16 min-w-0 items-center justify-between gap-3 rounded-full px-[22px] text-[17px] font-semibold ${
        engine.running ? "" : "opacity-70"
      }`}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <i
          aria-hidden="true"
          className={`size-[10px] flex-none rounded-full ${engine.running ? "bg-run-dot shadow-run-dot" : "bg-off"}`}
        />
        <span className="min-w-0 truncate">{engine.name}</span>
        <span className="min-w-0 truncate font-medium opacity-80">
          {engine.running ? (engine.model ?? "") : "off"}
        </span>
      </span>
      {/* The figure is short and never cut: the name beside it is what gives way. */}
      <span className="shrink-0 whitespace-nowrap tabular-nums">{value}</span>
    </div>
  );
}

/**
 * Liquid's Stats screen: four gauges of glass in a row, then an engine on a bar of glass each.
 * The wallpaper and the glass are already drawn by the look; words sit straight on the wallpaper,
 * so the screen's outer element carries its text shadow.
 */
export function Stats({ stats }: ScreenProps) {
  // The screen has room for four gauges and two engines. More than that is a design that does not
  // exist yet, so the extra ones are left off instead of running past the edge.
  const gpus = (Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2);
  const engines = (Array.isArray(stats.engines) ? stats.engines : []).slice(0, 2);
  const threads = Math.round(reading(stats.cpuThreads));
  const ram = share((reading(stats.ramUsedGb) / reading(stats.ramTotalGb)) * 100);
  // One gauge for the CPU, one for the memory, then one per GPU: the prototype's row of four.
  const gauges = [
    {
      value: `${Math.round(reading(stats.cpuLoad))}%`,
      arc: share(stats.cpuLoad),
      label: "CPU",
      detail: `${threads} ${threads === 1 ? "thread" : "threads"}`,
    },
    {
      value: amount(stats.ramUsedGb),
      arc: ram,
      label: "RAM",
      detail: `of ${amount(stats.ramTotalGb)} GB`,
    },
    ...gpus.map((gpu) => ({
      value: `${Math.round(reading(gpu.load))}%`,
      arc: share(gpu.load),
      label: gpu.name,
      detail: `${amount(gpu.usedGb)} of ${amount(gpu.totalGb)} GB`,
    })),
  ].slice(0, 4);
  const arcs = gauges.map((gauge) => gauge.arc);
  const busiest = arcs.indexOf(Math.max(...arcs));

  return (
    <div className="flex h-full flex-col justify-center gap-3 px-7 pt-3 pb-3 leading-[normal] [text-shadow:var(--st-text-shadow)]">
      <div className="grid grid-cols-4 gap-3">
        {gauges.map((gauge, index) => (
          <Gauge key={`${gauge.label}-${index}`} gradientId={`liquid-gauge-${index}`} busiest={index === busiest} {...gauge} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {engines.map((engine, index) => (
          <EngineBar key={`${engine.name}-${index}`} engine={engine} />
        ))}
      </div>
    </div>
  );
}
