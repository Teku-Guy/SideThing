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
import type { Engine, Gpu, Media, Stats as StatsData } from "../../data/types";
import type { Actions } from "../../state/actions";

/** The half circle the prototype draws, and its length (π × the 68 radius). */
const ARC_PATH = "M12 84A68 68 0 0 1 148 84";
const ARC_LENGTH = Math.PI * 68;

interface GaugeFacts {
  /** The big number over the arc's foot: "23%", "21.2". */
  value: string;
  /** How far round the arc has gone, 0 to 1. */
  share: number;
  /** Draws the arc and the number in the hot colour. */
  hot?: boolean;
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
function Gauge({ value, share, hot = false, label, detail, extra = "", busy }: GaugeFacts & { busy: boolean }) {
  return (
    // The buddy sits on the card that is working hardest.
    <div className="min-w-0 text-center" data-buddy-spot={busy || undefined} data-buddy-at="above">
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
              className={hot ? "stroke-hot" : "stroke-gauge"}
            />
          )}
        </svg>
        <div className={`absolute inset-x-0 -bottom-1 text-[40px] leading-[1.1] font-extrabold tracking-[-1px] tabular-nums ${hot ? "text-hot" : ""}`}>
          {value}
        </div>
      </div>
      <div className="mt-3 truncate text-[18px] font-bold">{label}</div>
      <div className="truncate text-[15px] text-sub">{detail}</div>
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
    hot: isHot(gpu),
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
export function Stats({
  stats,
  media: _media,
  actions: _actions,
}: {
  stats: StatsData;
  media: Media;
  actions: Actions;
}) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const busy = busiest(stats);
  // The CPU, the memory, then one gauge per GPU: the prototype's row of four.
  const gauges: GaugeFacts[] = [
    { label: "CPU", value: percent(stats.cpuLoad), share: loadShare(stats.cpuLoad), detail: cpuDetail(stats) },
    { label: "RAM", value: amount(stats.ramUsedGb), share: loadShare(ramPercent(stats)), detail: ramDetail(stats) },
    ...gpus.shown.map(gpuGauge),
  ];
  const more = [
    gpus.more > 0 ? `+${gpus.more} more ${gpus.more === 1 ? "GPU" : "GPUs"}` : "",
    engines.more > 0 ? `+${engines.more} more ${engines.more === 1 ? "engine" : "engines"}` : "",
  ].filter(Boolean);

  return (
    <div className="flex h-full flex-col justify-center px-9 pt-2">
      {/* line-height: normal, as the prototype has it, so each line sits where the picture does. */}
      <div data-parts className="leading-[normal]">
        <div data-parts className="grid grid-cols-4 gap-2">
          {gauges.map((gauge, index) => (
            <Gauge key={`${gauge.label}-${index}`} {...gauge} busy={index === busy} />
          ))}
        </div>
        <div className="mt-[22px] grid grid-cols-2 gap-9 border-t border-rule pt-[18px]">
          {engines.shown.map((engine, index) => (
            <EngineRow key={`${engine.name}-${index}`} engine={engine} />
          ))}
        </div>
        {more.length > 0 && <div className="mt-2 text-right text-[15px] font-semibold text-sub">{more.join(" · ")}</div>}
      </div>
    </div>
  );
}
