import { Sparkline } from "../../components/Sparkline";
import {
  amount,
  busiest,
  cpuDetail,
  engineLine,
  enginesToShow,
  gpuDetail,
  gpusToShow,
  isHot,
  percent,
  ramDetail,
  shortGpuName,
} from "../../data/stats";
import type { Engine, Gpu } from "../../data/types";
import { UNKNOWN } from "../../data/words";
import type { ScreenProps } from "../registry";
import { CARD, LABEL, MusicCard, TimerCard } from "./MiniCard";

/** "+2": how many more there are than the screen has cards for. */
function More({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span aria-label={`${count} more`} className="flex-none tracking-normal">
      {`+${count}`}
    </span>
  );
}

/** What a GPU's card says under its figure: its heat and power, then its memory. A line with nothing known is left out. */
function gpuLines(gpu: Gpu): string[] {
  const heat = gpuDetail({ ...gpu, usedGb: NaN, totalGb: NaN }, { withWatts: true });
  const memory = gpuDetail({ ...gpu, tempC: undefined });
  const lines = [heat, memory].filter((line) => line !== UNKNOWN);
  return lines.length > 0 ? lines : [UNKNOWN];
}

/** One card in the big row: a figure, a line or two about it, and its recent history edge to edge. */
function StatCard({
  label,
  name = label,
  value,
  unit,
  lines,
  history,
  fill,
  buddy,
  more = 0,
}: {
  label: string;
  /** The whole name, for a screen reader, when the label is a short one. */
  name?: string;
  value: string;
  /** A small word after the figure, such as "GB". */
  unit?: string;
  lines: string[];
  history: number[];
  /** The history's colour: the accent, the done colour, or the warning one. */
  fill: "acc" | "ok" | "warn";
  /** The buddy stands on the history of the card that is working hardest. */
  buddy: boolean;
  more?: number;
}) {
  return (
    <div className={`${CARD} flex flex-col px-[14px] pt-[14px]`}>
      <div className={`flex justify-between gap-2 text-sub ${LABEL}`}>
        <span aria-label={name} className="min-w-0 truncate">
          {label}
        </span>
        <More count={more} />
      </div>
      {/* The figure is short and never cut; the label and the lines about it give way. */}
      <div className={`mt-1 text-[48px] leading-[1.1] font-extrabold tracking-[-2px] whitespace-nowrap tabular-nums ${fill === "warn" ? "text-warn" : ""}`}>
        {value}
        {unit && <span className="ml-1 text-[18px] tracking-normal text-sub">{unit}</span>}
      </div>
      {lines.map((line) => (
        <div key={line} className="truncate text-[16px] leading-[1.35] font-medium text-sub tabular-nums">
          {line}
        </div>
      ))}
      {/* The history sits at the bottom and runs edge to edge over the card's padding. */}
      <div data-buddy-spot={buddy || undefined} data-buddy-at="above" className="mx-[-14px] mt-auto">
        <Sparkline history={history} fill={fill} className="block h-[96px] w-full" />
      </div>
    </div>
  );
}

/** One engine: a dot that says if it runs, what it is doing now, and the model it has loaded. */
function EngineCard({ engine, more, className = "" }: { engine: Engine; more: number; className?: string }) {
  return (
    <div className={`${CARD} px-4 py-3 ${engine.running ? "" : "text-sub"} ${className}`}>
      <div className={`flex items-center gap-[7px] text-sub ${LABEL}`}>
        <span aria-hidden="true" className={`size-[7px] flex-none rounded-full ${engine.running ? "bg-ok" : "bg-idle"}`} />
        <span className="min-w-0 flex-1 truncate">{engine.name}</span>
        <More count={more} />
      </div>
      <div className="mt-[3px] truncate text-[21px] leading-[1.35] font-extrabold tracking-[-0.8px] tabular-nums">{engineLine(engine)}</div>
      <div className="truncate text-[14px] text-sub">{engine.running ? (engine.model ?? "") : ""}</div>
    </div>
  );
}

/**
 * Bento's Stats screen: a tray of cards. The big row is the machine: CPU, memory, one card
 * per GPU, each with its recent history. The bottom row is the engines, a little of Now
 * playing, and a little of the Pomodoro timer.
 */
export function Stats({ stats, media, pomodoro, actions, open }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const cards = [
    { label: "CPU", value: percent(stats.cpuLoad), lines: [cpuDetail(stats)], history: stats.cpuHistory, fill: "ok" as const },
    {
      label: "RAM",
      value: amount(stats.ramUsedGb),
      unit: amount(stats.ramUsedGb) === UNKNOWN ? undefined : "GB",
      lines: [ramDetail(stats)],
      history: stats.ramHistory,
      fill: "acc" as const,
    },
    ...gpus.shown.map((gpu, index) => ({
      label: shortGpuName(gpu.name),
      name: gpu.name,
      value: percent(gpu.load),
      lines: gpuLines(gpu),
      history: gpu.history,
      fill: isHot(gpu) ? ("warn" as const) : ("acc" as const),
      more: index === gpus.shown.length - 1 ? gpus.more : 0,
    })),
  ];
  const hardest = busiest(stats);

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-[10px] px-6 pt-2.5 pb-3.5 leading-[normal]">
      {/* As many columns as there are cards, so a machine with fewer GPUs leaves no hole. */}
      <div className="grid min-h-0 gap-[10px]" style={{ gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))` }}>
        {cards.map((card, index) => (
          <StatCard key={index} {...card} buddy={index === hardest} />
        ))}
      </div>
      <div className="grid min-h-0 grid-cols-[1fr_1fr_1.5fr_1fr] gap-[10px]">
        {engines.shown.map((engine, index) => (
          <EngineCard
            key={index}
            engine={engine}
            more={index === engines.shown.length - 1 ? engines.more : 0}
            className={engines.shown.length === 1 ? "col-span-2" : ""}
          />
        ))}
        {engines.shown.length === 0 && (
          <div className={`${CARD} col-span-2 flex items-center px-4 text-[16px] font-bold text-sub`}>No AI engine found</div>
        )}
        <MusicCard media={media} actions={actions} open={open} />
        <TimerCard pomodoro={pomodoro} open={open} />
      </div>
    </div>
  );
}
