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
} from "../../data/stats";
import type { Engine } from "../../data/types";
import { NOT_RUNNING, RUNNING } from "../../data/words";
import type { ScreenProps } from "../registry";

/** The gauge's box, the width of its arc, and the circle the middle of the arc rides on. */
const GAUGE = 132;
const ARC = 10;
const ARC_R = (GAUGE - ARC) / 2;
const ARC_C = 2 * Math.PI * ARC_R;

/** One round reading in the row: a figure in the ring, a name, and a line about it. */
interface GaugeSpec {
  label: string;
  /** The whole name, for a screen reader, when the label is a short one. */
  name?: string;
  /** The figure in the middle of the ring, such as "23%". */
  value: string;
  detail: string;
  /** 0 to 1, how far the arc has gone. */
  share: number;
  /** Working hard or running hot: the arc and the figure take the warning colour. */
  hot?: boolean;
}

/**
 * One gauge: a glass panel holding a ring with the figure inside it. The arc is a stroke whose
 * dash is the share of the ring gone; its two gradient ends are this gauge's two tokens, which
 * is why they are applied through style (a gradient stop cannot read a token from a class).
 * The buddy stands on the busiest one.
 */
function Gauge({ gauge, index, isBusiest }: { gauge: GaugeSpec; index: number; isBusiest: boolean }) {
  const arc = `aurora-gauge-${index}`;
  const middle = GAUGE / 2;
  return (
    <div
      role="group"
      aria-label={gauge.name ?? gauge.label}
      data-buddy-spot={isBusiest || undefined}
      data-buddy-at={isBusiest ? "above" : undefined}
      className="min-w-0 rounded-[20px] border border-glass-line px-1.5 pb-3.5 pt-4 text-center shadow-glass backdrop-blur-[24px]"
      style={{ backgroundImage: "var(--st-glass)" }}
    >
      <div className="relative mx-auto" style={{ width: GAUGE, height: GAUGE }}>
        <svg width={GAUGE} height={GAUGE} className="block -rotate-90" aria-hidden="true">
          <defs>
            <linearGradient id={arc} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: `var(--st-gauge-${index + 1}a)` }} />
              <stop offset="1" style={{ stopColor: `var(--st-gauge-${index + 1}b)` }} />
            </linearGradient>
          </defs>
          <circle cx={middle} cy={middle} r={ARC_R} fill="none" strokeWidth={ARC} style={{ stroke: "var(--st-ring-track)" }} />
          {/* Left out at 0: the round ends would draw a dot. */}
          {gauge.share > 0 && (
            <circle
              cx={middle}
              cy={middle}
              r={ARC_R}
              fill="none"
              strokeWidth={ARC}
              strokeLinecap="round"
              strokeDasharray={`${ARC_C * gauge.share} ${ARC_C}`}
              style={{ stroke: gauge.hot ? "var(--st-warn)" : `url(#${arc})` }}
            />
          )}
        </svg>
        <div
          className={`absolute inset-0 grid place-content-center text-[34px] font-extrabold tracking-[-0.8px] tabular-nums ${
            gauge.hot ? "text-warn" : ""
          }`}
        >
          {gauge.value}
        </div>
      </div>
      <div className="mt-2.5 truncate text-[17px] font-bold">{gauge.label}</div>
      <div className="mt-[2px] truncate text-[16px] font-medium tracking-[-0.3px] text-sub">{gauge.detail}</div>
    </div>
  );
}

/**
 * One engine: its name and a chip saying whether it runs, then what it is running and how fast.
 * A stopped engine has nothing more to say, so its name and its quiet chip stand in the middle.
 */
function EngineCard({ engine }: { engine: Engine }) {
  return (
    <div
      className="flex min-w-0 flex-col justify-center rounded-[20px] border border-glass-line px-[18px] py-[14px] shadow-glass backdrop-blur-[24px]"
      style={{ backgroundImage: "var(--st-glass)" }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className={`min-w-0 truncate text-[18px] font-extrabold ${engine.running ? "" : "text-sub"}`}>{engine.name}</span>
        {/* The state is said in words, so the chip's colour is never the only signal. */}
        <span
          className={`shrink-0 rounded-[11px] px-[11px] py-[4px] text-[14px] font-bold whitespace-nowrap ${
            engine.running ? "bg-run text-run-ink" : "bg-fg/10"
          }`}
        >
          {engine.running ? RUNNING : NOT_RUNNING}
        </span>
      </div>
      {engine.running && (
        <div className="mt-2 flex justify-between gap-3 text-[17px] text-sub">
          <span className="min-w-0 truncate">{engine.model ?? ""}</span>
          {/* The rate is short and never cut: the model beside it is what gives way. */}
          <b className="shrink-0 font-bold whitespace-nowrap text-fg tabular-nums">{engineLine(engine)}</b>
        </div>
      )}
    </div>
  );
}

/**
 * Aurora's Stats screen: a row of four glass gauges over the sky, then one glass card per
 * engine. Nothing here is a control, so no action is wired.
 */
export function Stats({ stats }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const ram = ramPercent(stats);
  const gauges: GaugeSpec[] = [
    { label: "CPU", value: percent(stats.cpuLoad), detail: cpuDetail(stats), share: loadShare(stats.cpuLoad) },
    {
      label: "RAM",
      value: percent(ram),
      detail: ram === undefined ? ramDetail(stats) : `${amount(stats.ramUsedGb, stats.ramTotalGb)} ${ramDetail(stats)}`,
      share: loadShare(ram),
    },
    ...gpus.shown.map((gpu) => ({
      label: shortGpuName(gpu.name),
      name: gpu.name,
      value: percent(gpu.load),
      detail: gpuDetail(gpu),
      share: loadShare(gpu.load),
      hot: isHot(gpu),
    })),
  ];
  const most = busiest(stats);
  const hidden = [
    gpus.more > 0 && `+${gpus.more} more ${gpus.more === 1 ? "GPU" : "GPUs"}`,
    engines.more > 0 && `+${engines.more} more ${engines.more === 1 ? "engine" : "engines"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="relative h-full px-7 pt-[74px]">
      {/* From the top, not centred: the row stays put when the last line comes, and the buddy on
          it stays clear of the tabs. leading-[normal], as the prototype has it. */}
      <div className="flex flex-col gap-3 leading-[normal]">
        <div className="grid grid-cols-4 gap-3">
          {gauges.map((gauge, index) => (
            <Gauge key={`${gauge.label}-${index}`} gauge={gauge} index={index} isBusiest={index === most} />
          ))}
        </div>
        <div className="grid auto-rows-[84px] grid-cols-2 gap-3">
          {engines.shown.map((engine, index) => (
            <EngineCard key={`${engine.name}-${index}`} engine={engine} />
          ))}
        </div>
        {hidden && <div className="text-center text-[15px] font-semibold text-sub">{hidden}</div>}
      </div>
    </div>
  );
}
