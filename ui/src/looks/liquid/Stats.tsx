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
import type { Engine } from "../../data/types";
import { enginesLine, lastSeen, moreOf } from "../../data/words";
import type { ScreenProps } from "../registry";

/** The length of a whole ring of this radius. */
const RADIUS = 65;
const RING = 2 * Math.PI * RADIUS;

/**
 * One gauge: a ring of glass with the figure in the middle, a name under it and one line about it.
 * The arc is a share of the ring; its colours are the look's tokens. The arc of a busy GPU is amber.
 * Only a temperature that is too high is written in the warning colour: busy is not hot.
 */
function Gauge({
  arc,
  amber = false,
  value,
  label,
  heat,
  detail,
  buddy,
}: {
  /** How far the arc has gone, 0 to 1. */
  arc: number;
  /** Draws the arc in amber. */
  amber?: boolean;
  value: string;
  label: string;
  /** The temperature the detail begins with, when it is too high. */
  heat?: string;
  detail: string;
  /** The gauge with the highest load: the buddy stands on it. */
  buddy: boolean;
}) {
  return (
    <div
      data-buddy-spot={buddy || undefined}
      data-buddy-at={buddy ? "above" : undefined}
      className="lg min-w-0 rounded-look px-2 pt-4 pb-3.5 text-center"
    >
      <div className="relative mx-auto size-[140px]">
        <svg width="140" height="140" aria-hidden="true" className="block -rotate-90">
          <circle cx="70" cy="70" r={RADIUS} fill="none" strokeWidth="10" style={{ stroke: "var(--st-gauge-track)" }} />
          {arc > 0 && (
            <circle
              cx="70"
              cy="70"
              r={RADIUS}
              fill="none"
              strokeWidth="10"
              strokeLinecap="round"
              style={{ stroke: amber ? "var(--st-gauge-sweep-hot)" : "var(--st-gauge-sweep)" }}
              strokeDasharray={`${RING * arc} ${RING}`}
            />
          )}
        </svg>
        <div className="absolute inset-0 grid place-content-center text-[38px] font-bold tracking-[-0.6px] tabular-nums">
          {value}
        </div>
      </div>
      <div className="mt-2 truncate text-[19px] font-bold">{label}</div>
      <div className="truncate text-[14px] font-semibold text-caption">
        {heat && <span className="text-warn">{heat}</span>}
        {heat ? detail.slice(heat.length) : detail}
      </div>
    </div>
  );
}

/** One engine on a bar of glass: its name over the model it runs, and what it is doing now. */
function EngineBar({ engine }: { engine: Engine }) {
  const model = engine.running ? (engine.model ?? "") : "";
  return (
    <div className="lg flex h-[76px] min-w-0 items-center justify-between gap-3 rounded-full px-[26px]">
      <span className="flex min-w-0 items-center gap-3">
        <i aria-hidden="true" className={`size-[10px] flex-none rounded-full ${engine.running ? "bg-run-dot shadow-run-dot" : "bg-off"}`} />
        <span className="min-w-0">
          <span className="block truncate text-[19px] font-bold">{engine.name}</span>
          {model && <span className="block truncate text-[14px] font-semibold text-caption">{model}</span>}
        </span>
      </span>
      {/* The figure is short and never cut: the name beside it is what gives way. */}
      <span className={`shrink-0 font-bold whitespace-nowrap tabular-nums ${engine.running ? "text-[22px]" : "text-[16px] text-caption"}`}>
        {engineLine(engine)}
      </span>
    </div>
  );
}

/**
 * Liquid's Stats screen: up to four gauges of glass in a row, then an engine on a bar of glass
 * each. The wallpaper and the glass are already drawn by the look; words sit straight on the
 * wallpaper, so the screen's outer element carries its text shadow.
 */
export function Stats({ stats, staleSec }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const ram = ramPercent(stats);
  const gauges = [
    { value: percent(stats.cpuLoad), load: stats.cpuLoad, label: "CPU", detail: cpuDetail(stats) },
    { value: amount(stats.ramUsedGb), load: ram, label: "RAM", detail: ramDetail(stats) },
    ...gpus.shown.map((gpu) => ({
      value: percent(gpu.load),
      load: gpu.load,
      amber: busy(gpu.load),
      label: shortGpuName(gpu.name),
      heat: tooWarm(gpu.tempC) ? temperature(gpu) : undefined,
      detail: gpuDetail(gpu),
    })),
  ];
  const top = busiest(stats);
  const more = [
    gpus.more > 0 ? moreOf(gpus.more, "GPU") : "",
    engines.more > 0 ? moreOf(engines.more, "engine") : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const note = lastSeen(staleSec) || more;
  const noEngines = enginesLine(stats);

  return (
    <div className="flex h-full flex-col justify-center gap-3 px-7 pt-3 pb-3 leading-[normal] [text-shadow:var(--st-text-shadow)]">
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${gauges.length}, minmax(0, 1fr))` }}>
        {gauges.map(({ load, ...gauge }, index) => (
          <Gauge key={`${gauge.label}-${index}`} arc={loadShare(load)} buddy={index === top} {...gauge} />
        ))}
      </div>
      <div className="relative grid grid-cols-2 gap-3">
        {engines.shown.map((engine, index) => (
          <EngineBar key={`${engine.name}-${index}`} engine={engine} />
        ))}
        {noEngines && (
          <div className="lg col-span-2 flex h-[76px] items-center rounded-full px-[26px] text-[17px] font-bold">
            <span>{noEngines}</span>
          </div>
        )}
        {/* It hangs in the space under the bars and takes no height, so the gauges stay where they are. */}
        {note && (
          <div className="absolute inset-x-0 top-full mt-3 flex justify-center">
            <div className="lg lg-small rounded-full px-4 py-1.5 text-[14px] font-semibold whitespace-nowrap">
              <span>{note}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
