import { Icon } from "../../components/Icon";
import { Sparkline } from "../../components/Sparkline";
import {
  amount,
  busiest,
  cpuDetail,
  engineLine,
  enginesToShow,
  gpuDetail,
  gpusToShow,
  percent,
  ramDetail,
  shortGpuName,
  temperature,
  tooWarm,
} from "../../data/stats";
import type { Engine, Gpu } from "../../data/types";
import { UNKNOWN, enginesLine, lastSeen, moreOf } from "../../data/words";
import type { ScreenProps } from "../registry";
import { CARD, LABEL, MusicCard, TimerCard } from "./MiniCard";

/** What a GPU's card says under its figure, beside its temperature: its power, then its memory. "" is not known. */
function gpuWords(gpu: Gpu): { power: string; memory: string } {
  const only = (part: string) => (part === UNKNOWN ? "" : part);
  return {
    power: only(gpuDetail({ ...gpu, tempC: undefined, usedGb: undefined, totalGb: undefined }, { withWatts: true })),
    memory: only(gpuDetail({ ...gpu, tempC: undefined })),
  };
}

/** The heat and power line. The temperature is the brightest part, and the only one that ever takes the warning colour. */
function HeatLine({ gpu, power }: { gpu: Gpu; power: string }) {
  const heat = temperature(gpu);
  const warm = tooWarm(gpu.tempC);
  if (!heat && !power) return null;
  return (
    <div className={`${LINE} flex items-center`}>
      {warm && <Icon name="alert" className="mr-1 flex-none text-[18px] text-warn" />}
      {heat && <b className={`flex-none text-[18px] leading-[1.2] font-bold ${warm ? "text-warn" : "text-soft"}`}>{heat}</b>}
      {power && <span className="min-w-0 truncate whitespace-pre">{heat ? ` · ${power}` : power}</span>}
    </div>
  );
}

/** A quiet line under a figure. */
const LINE = "truncate text-[16px] leading-[1.35] font-medium text-sub tabular-nums";

/** One card in the big row: a figure, a line or two about it, and its recent history edge to edge. */
function StatCard({
  label,
  name = label,
  value,
  unit,
  line,
  gpu,
  history,
  fill,
  buddy,
  more = "",
  seen = "",
}: {
  label: string;
  /** The whole name, for a screen reader, when the label is a short one. */
  name?: string;
  value: string;
  /** A small word after the figure, such as "GB". */
  unit?: string;
  /** What to say about the figure. A GPU says its heat, power and memory instead. */
  line?: string;
  gpu?: Gpu;
  history: number[];
  /** The history's colour: the accent or the done colour. */
  fill: "acc" | "ok";
  /** The buddy stands on the history of the card that is working hardest. */
  buddy: boolean;
  /** What the screen has no card for: "+2 more GPUs". */
  more?: string;
  /** How long ago the readings stopped coming. The first card says it for all of them. */
  seen?: string;
}) {
  const words = gpu ? gpuWords(gpu) : { power: "", memory: line ?? "" };
  const silent = !words.power && !words.memory && !(gpu && temperature(gpu));
  return (
    <div className={`${CARD} flex flex-col px-[14px] pt-[14px]`}>
      <div aria-label={name} className={`text-sub ${LABEL}`}>
        {label}
      </div>
      {/* The figure is short and never cut; the label and the lines about it give way. */}
      <div className="mt-1 text-[48px] leading-[1.1] font-extrabold tracking-[-2px] whitespace-nowrap tabular-nums">
        {value}
        {unit && <span className="ml-1 text-[18px] tracking-normal text-sub">{unit}</span>}
      </div>
      {gpu && <HeatLine gpu={gpu} power={words.power} />}
      {(words.memory || silent) && <div className={LINE}>{words.memory || UNKNOWN}</div>}
      {more && <div className="mt-1 truncate text-[14px] font-bold text-soft">{more}</div>}
      {seen && <div className="mt-1 text-[14px] leading-[1.25] font-bold text-balance text-soft">{seen}</div>}
      {/* The history sits at the bottom and runs edge to edge over the card's padding. */}
      <div data-buddy-spot={buddy || undefined} data-buddy-at="above" className="mx-[-14px] mt-auto">
        <Sparkline history={history} fill={fill} className="block h-[96px] w-full" />
      </div>
    </div>
  );
}

/**
 * One engine: a dot that says if it runs, what it is doing now, and the model it has loaded. The
 * last card gives the model's line up to `more`, the engines there is no card for.
 */
function EngineCard({ engine, more = "", className = "" }: { engine: Engine; more?: string; className?: string }) {
  return (
    <div className={`${CARD} px-4 py-3 ${engine.running ? "" : "text-sub"} ${className}`}>
      <div className={`flex items-center gap-[7px] text-sub ${LABEL}`}>
        <span aria-hidden="true" className={`size-[7px] flex-none rounded-full ${engine.running ? "bg-ok" : "bg-idle"}`} />
        <span className="min-w-0 flex-1 truncate">{engine.name}</span>
      </div>
      <div className="mt-[3px] truncate text-[21px] leading-[1.35] font-extrabold tracking-[-0.8px] tabular-nums">{engineLine(engine)}</div>
      <div className={`truncate text-[14px] ${more ? "font-bold text-soft" : "text-sub"}`}>{more || (engine.running ? (engine.model ?? "") : "")}</div>
    </div>
  );
}

/**
 * Bento's Stats screen: a tray of cards. The big row is the machine: CPU, memory, one card
 * per GPU, each with its recent history. The bottom row is the engines, a little of Now
 * playing, and a little of the Pomodoro timer.
 */
export function Stats({ stats, media, pomodoro, actions, staleSec, open }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const cards = [
    { label: "CPU", value: percent(stats.cpuLoad), line: cpuDetail(stats), history: stats.cpuHistory, fill: "ok" as const, seen: lastSeen(staleSec) },
    {
      label: "RAM",
      value: amount(stats.ramUsedGb),
      unit: amount(stats.ramUsedGb) === UNKNOWN ? undefined : "GB",
      line: ramDetail(stats),
      history: stats.ramHistory,
      fill: "acc" as const,
    },
    ...gpus.shown.map((gpu, index) => ({
      label: shortGpuName(gpu.name),
      name: gpu.name,
      value: percent(gpu.load),
      gpu,
      history: gpu.history,
      fill: "acc" as const,
      more: index === gpus.shown.length - 1 && gpus.more > 0 ? moreOf(gpus.more, "GPU") : "",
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
            more={index === engines.shown.length - 1 && engines.more > 0 ? moreOf(engines.more, "engine") : ""}
            className={engines.shown.length === 1 ? "col-span-2" : ""}
          />
        ))}
        {engines.shown.length === 0 && (
          <div className={`${CARD} col-span-2 flex items-center px-4 text-[16px] font-bold text-sub`}>{enginesLine(stats)}</div>
        )}
        <MusicCard media={media} actions={actions} open={open} />
        <TimerCard pomodoro={pomodoro} open={open} />
      </div>
    </div>
  );
}
