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
import { Icon } from "../../components/Icon";
import type { Engine, Gpu } from "../../data/types";
import { enginesLine, lastSeen, moreOf } from "../../data/words";
import type { ScreenProps } from "../registry";

/** The half circle the prototype draws, and its length (π × the 68 radius). */
const ARC_PATH = "M12 84A68 68 0 0 1 148 84";
const ARC_LENGTH = Math.PI * 68;

interface GaugeFacts {
  /** The big number over the arc's foot: "23%", "21.2". */
  value: string;
  /** How far round the arc has gone, 0 to 1. */
  share: number;
  /** A high load: the arc takes the soft yellow. Busy is not hot, so the number stays as it is. */
  busy?: boolean;
  /** A temperature over the limit, which `detail` begins with: it alone is drawn as a warning. */
  warm?: string;
  label: string;
  detail: string;
  /** A second quiet line, for what does not fit on the first. */
  extra?: string;
}

/**
 * One half-circle gauge: the track, the arc swept to the share, the reading sitting on
 * the track's line, and the label and detail under it. The arc's length depends on the
 * reading, so it is built here, in the component, not in a token.
 */
function Gauge({ value, share, busy = false, warm = "", label, detail, extra = "", buddy }: GaugeFacts & { buddy: boolean }) {
  return (
    // The buddy sits on the card that is working hardest.
    <div className="min-w-0 text-center" data-buddy-spot={buddy || undefined} data-buddy-at="above">
      <div className="relative mx-auto h-[99px] w-[172px]">
        <svg width="172" height="99" viewBox="0 0 160 92" aria-hidden="true">
          <path d={ARC_PATH} fill="none" strokeWidth="14" strokeLinecap="round" className="stroke-rule" />
          {/* At 0 a round-ended dash would still draw a dot. */}
          {share > 0 && (
            <path
              d={ARC_PATH}
              fill="none"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={`${share * ARC_LENGTH} 214`}
              className={busy ? "stroke-hot" : "stroke-gauge"}
            />
          )}
        </svg>
        <div className="absolute inset-x-0 -bottom-1 text-[40px] leading-[1.1] font-extrabold tracking-[-1px] tabular-nums">{value}</div>
      </div>
      <div className="mt-3 truncate text-[18px] font-bold">{label}</div>
      <div className="h-[18px] truncate text-[15px] text-sub">
        {warm && (
          <span className="text-[18px] leading-none font-extrabold text-bad">
            <Icon name="alert" className="mr-1 -mt-1 inline-block" />
            {warm}
          </span>
        )}
        {detail.slice(warm.length)}
      </div>
      <div className="h-[18px] truncate text-[15px] text-sub">{extra}</div>
    </div>
  );
}

/** A GPU's gauge: temperature and memory on one line, and the watts, which do not fit beside them, on the next. */
function gpuGauge(gpu: Gpu): GaugeFacts {
  const detail = gpuDetail(gpu);
  const all = gpuDetail(gpu, { withWatts: true });
  return {
    label: shortGpuName(gpu.name),
    value: percent(gpu.load),
    share: loadShare(gpu.load),
    busy: busy(gpu.load),
    warm: tooWarm(gpu.tempC) ? temperature(gpu) : "",
    detail,
    extra: all.startsWith(`${detail} · `) ? all.slice(detail.length + 3) : "",
  };
}

/** One engine: its name with a dot, what it is doing opposite, and its model under it. */
function EngineRow({ engine }: { engine: Engine }) {
  return (
    <div className={`min-w-0 ${engine.running ? "" : "text-faint"}`}>
      <div className="flex justify-between gap-3 text-[20px] font-extrabold">
        <span className="flex min-w-0 items-center gap-[10px]">
          <i aria-hidden="true" className={`size-[9px] flex-none rounded-full ${engine.running ? "bg-acc" : "bg-line"}`} />
          <span className="min-w-0 truncate">{engine.name}</span>
        </span>
        {/* The value is short and never cut: the name beside it is what gives way. */}
        <span className={`shrink-0 whitespace-nowrap tabular-nums ${engine.running ? "" : "text-[16px] leading-[24px] font-semibold"}`}>{engineLine(engine)}</span>
      </div>
      <div className="mt-[3px] h-5 truncate pl-[19px] text-[16px] text-sub">{engine.running ? (engine.model ?? "") : ""}</div>
    </div>
  );
}

/**
 * Vinyl's Stats screen: a row of four half-circle gauges, and under a rule the two
 * engines, each with its rate and what it is running. No controls, as the slice has none.
 */
export function Stats({ stats, staleSec }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const hardest = busiest(stats);
  // The CPU, the memory, then one gauge per GPU: the prototype's row of four.
  const gauges: GaugeFacts[] = [
    { label: "CPU", value: percent(stats.cpuLoad), share: loadShare(stats.cpuLoad), detail: cpuDetail(stats) },
    { label: "RAM", value: amount(stats.ramUsedGb), share: loadShare(ramPercent(stats)), detail: ramDetail(stats) },
    ...gpus.shown.map(gpuGauge),
  ];
  const more = [
    gpus.more > 0 ? moreOf(gpus.more, "GPU") : "",
    engines.more > 0 ? moreOf(engines.more, "engine") : "",
  ].filter(Boolean);
  const seen = lastSeen(staleSec);

  return (
    <div className="flex h-full flex-col justify-center px-9 pt-2">
      {/* line-height: normal, as the prototype has it, so each line sits where the picture does. */}
      <div data-parts className="relative leading-[normal]">
        <div data-parts className="grid grid-cols-4 gap-2">
          {gauges.map((gauge, index) => (
            <Gauge key={`${gauge.label}-${index}`} {...gauge} buddy={index === hardest} />
          ))}
          {/* True both when the PC has none and when it has not told yet, which nothing here can tell apart. */}
          {gpus.shown.length === 0 && <div className="col-span-2 self-center text-center text-[18px] font-semibold text-sub">No GPU readings</div>}
        </div>
        <div className="mt-[22px] grid grid-cols-2 gap-9 border-t border-rule pt-[18px]">
          {engines.shown.map((engine, index) => (
            <EngineRow key={`${engine.name}-${index}`} engine={engine} />
          ))}
          {engines.shown.length === 0 && <div className="col-span-2 text-[18px] font-semibold text-sub">{enginesLine(stats)}</div>}
        </div>
        {/* It hangs under the engines and takes no height, so the gauges stay where they are when it comes. */}
        {seen && <div className="absolute inset-x-0 top-full mt-2 text-right text-[15px] font-semibold text-sub">{seen}</div>}
        {!seen && more.length > 0 && <div className="mt-2 text-right text-[15px] font-semibold text-sub">{more.join(" · ")}</div>}
      </div>
    </div>
  );
}
