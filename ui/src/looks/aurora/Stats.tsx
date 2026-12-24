import type { Engine } from "../../data/types";
import type { ScreenProps } from "../registry";

/** The ring is 108 px wide with an 8 px arc, so the circle rides at r 50 (the arc's middle). */
const RING_C = 2 * Math.PI * 50;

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

/** How far a gauge arc has gone, from a 0 to 100 reading: 0 to 1. */
function arcShare(value: number | undefined): number {
  return Math.max(0, Math.min(1, reading(value) / 100));
}

/** One round reading in the row: a figure in the ring, a name, and a line about it. */
interface GaugeSpec {
  label: string;
  /** The figure in the middle of the ring, such as "23%" or "21.2". */
  value: string;
  detail: string;
  /** 0 to 1, how far the arc has gone. */
  share: number;
}

/**
 * One gauge: a glass panel holding a ring with the figure inside it. The arc is a stroke whose
 * dash is the share of the ring gone; its two gradient ends are this gauge's two tokens, which
 * is why they are applied through style (a gradient stop cannot read a token from a class).
 * The buddy stands on the busiest one.
 */
function Gauge({ gauge, index, busiest }: { gauge: GaugeSpec; index: number; busiest: boolean }) {
  const arc = `aurora-gauge-${index}`;
  return (
    <div
      data-buddy-spot={busiest || undefined}
      data-buddy-at={busiest ? "above" : undefined}
      className="rounded-[20px] border border-glass-line px-2 pb-3.5 pt-4 text-center shadow-glass backdrop-blur-[24px]"
      style={{ backgroundImage: "var(--st-glass)" }}
    >
      <div className="relative mx-auto h-[108px] w-[108px]">
        <svg width="108" height="108" className="block" style={{ transform: "rotate(-90deg)" }}>
          <defs>
            <linearGradient id={arc} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: `var(--st-gauge-${index + 1}a)` }} />
              <stop offset="1" style={{ stopColor: `var(--st-gauge-${index + 1}b)` }} />
            </linearGradient>
          </defs>
          <circle cx="54" cy="54" r="50" fill="none" strokeWidth="8" style={{ stroke: "var(--st-ring-track)" }} />
          <circle
            cx="54"
            cy="54"
            r="50"
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${RING_C * gauge.share} ${RING_C}`}
            style={{ stroke: `url(#${arc})` }}
          />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <div className="text-[24px] font-extrabold tracking-[-0.8px] tabular-nums">{gauge.value}</div>
        </div>
      </div>
      <div className="mt-2.5 truncate text-[16px] font-bold">{gauge.label}</div>
      <div className="mt-[2px] truncate text-[15px] text-fg/62">{gauge.detail}</div>
    </div>
  );
}

/**
 * One engine: its name and a chip saying whether it runs, then what it is running and, for a
 * running one, how fast. A stopped engine fades, and its chip is a quiet one instead.
 */
function EngineCard({ engine }: { engine: Engine }) {
  const rate = engine.tokensPerSec;
  const value = !engine.running
    ? ""
    : rate !== undefined && Number.isFinite(rate)
      ? `${amount(rate)} tok/s`
      : "Running";
  return (
    <div
      className={`rounded-[20px] border border-glass-line px-[18px] py-[14px] shadow-glass backdrop-blur-[24px] ${
        engine.running ? "" : "opacity-[0.62]"
      }`}
      style={{ backgroundImage: "var(--st-glass)" }}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-[17px] font-extrabold">{engine.name}</span>
        {/* The state is said in words, so the chip's colour is never the only signal. */}
        {engine.running ? (
          <span className="shrink-0 rounded-[11px] bg-run px-[11px] py-[4px] text-[14px] font-bold whitespace-nowrap text-run-ink">
            Running
          </span>
        ) : (
          <span className="shrink-0 rounded-[11px] bg-fg/16 px-[11px] py-[4px] text-[14px] font-bold whitespace-nowrap">
            Off
          </span>
        )}
      </div>
      <div className="mt-2 flex justify-between gap-3 text-[16px] text-fg/75">
        <span className="min-w-0 truncate">{engine.running ? (engine.model ?? "") : "No model loaded"}</span>
        {/* The rate is short and never cut: the model beside it is what gives way. */}
        <b className="shrink-0 font-bold whitespace-nowrap text-fg tabular-nums">{value}</b>
      </div>
    </div>
  );
}

/**
 * Aurora's Stats screen: a row of four glass gauges over the sky, then one glass card per
 * engine. Nothing here is a control, so no action is wired.
 */
export function Stats({ stats }: ScreenProps) {
  // The screen has room for two GPUs and two engines; more than that is left off.
  const gpus = (Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2);
  const engines = (Array.isArray(stats.engines) ? stats.engines : []).slice(0, 2);
  const threads = Math.round(reading(stats.cpuThreads));
  const ramTotal = reading(stats.ramTotalGb);
  // The RAM arc follows the share used rounded to a whole percent, as the prototype draws it.
  const ramShare =
    ramTotal > 0 ? Math.max(0, Math.min(1, Math.round((reading(stats.ramUsedGb) / ramTotal) * 100) / 100)) : 0;
  const gauges: GaugeSpec[] = [
    {
      label: "CPU",
      value: percent(stats.cpuLoad),
      detail: `${threads} ${threads === 1 ? "thread" : "threads"}`,
      share: arcShare(stats.cpuLoad),
    },
    {
      label: "RAM",
      value: amount(stats.ramUsedGb),
      detail: `of ${amount(stats.ramTotalGb)} GB`,
      share: ramShare,
    },
    ...gpus.map((gpu) => ({
      label: gpu.name,
      value: percent(gpu.load),
      detail: `${amount(gpu.usedGb)} of ${amount(gpu.totalGb)} GB`,
      share: arcShare(gpu.load),
    })),
  ];
  const shares = gauges.map((gauge) => gauge.share);
  const busiest = shares.indexOf(Math.max(...shares));

  return (
    <div className="relative flex h-full flex-col px-7 pt-[14px]">
      {/* leading-[normal], as the prototype has it, so each line sits where the picture does. */}
      <div className="flex flex-1 flex-col justify-center gap-3 pb-3 leading-[normal]">
        <div className="grid grid-cols-4 gap-3">
          {gauges.map((gauge, index) => (
            <Gauge key={`${gauge.label}-${index}`} gauge={gauge} index={index} busiest={index === busiest} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {engines.map((engine, index) => (
            <EngineCard key={`${engine.name}-${index}`} engine={engine} />
          ))}
        </div>
      </div>
    </div>
  );
}
