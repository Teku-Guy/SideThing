import { awayLine } from "../../components/lines";
import { MiniPlayer } from "../../components/MiniPlayer";
import { Sparkline } from "../../components/Sparkline";
import {
  amount,
  busy,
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
import type { Engine } from "../../data/types";
import { enginesLine, lastSeen, moreOf, pcName, UNKNOWN } from "../../data/words";
import type { ScreenProps } from "../registry";

/** One card in the row under the heading: a figure, a line about it, and its recent history. */
interface Card {
  label: string;
  value: string;
  /** A small word after the figure, such as "GB". */
  unit?: string;
  /** A GPU's temperature, at the right end of the label's line. */
  temp?: string;
  detail: string;
  history: number[];
  /** Draws the temperature in the warning colour. */
  warm?: boolean;
  /** Draws the history in the warning colour. Busy is not hot, so this never colours the temperature. */
  loaded?: boolean;
}

function StatCard({ label, value, unit, temp, detail, history, warm = false, loaded = false }: Card) {
  return (
    <div className="min-w-0 overflow-hidden rounded-[10px] border border-fg/6 bg-card shadow-card">
      {/* The padding is on a wrapper, so the history below it can run from edge to edge. */}
      <div className="px-3 pt-3 pb-2">
        <div className="flex h-6 items-center justify-between gap-1 font-bold text-sub">
          <span className="min-w-0 truncate text-[14px] tracking-[1.4px] uppercase">{label}</span>
          {temp && <span className={`flex-none text-[22px] tabular-nums ${warm ? "text-warn" : ""}`}>{temp}</span>}
        </div>
        <div className="truncate text-[44px] leading-[1.2] font-extrabold tracking-[-1.5px] tabular-nums">
          {value}
          {unit && value !== UNKNOWN && <span className="text-[18px] tracking-normal text-sub">{` ${unit}`}</span>}
        </div>
        <div className="truncate text-[15px] tracking-[-0.2px] text-sub">{detail}</div>
      </div>
      <Sparkline history={history} fill={loaded ? "warn" : "acc"} className="block h-[60px] w-full" />
    </div>
  );
}

/** One engine: its name, what it is doing now, and what it is running. */
function EngineCard({ engine }: { engine: Engine }) {
  return (
    <div
      className={`min-w-0 rounded-[10px] border border-fg/6 bg-card px-[14px] py-3 shadow-card ${engine.running ? "" : "text-sub"}`}
    >
      <div className="flex items-center gap-2 text-[18px] font-bold">
        <span aria-hidden="true" className={`size-2 flex-none rounded-full ${engine.running ? "bg-acc" : "bg-off"}`} />
        <span className="min-w-0 flex-1 truncate">{engine.name}</span>
        {/* The value is short and never cut: the name beside it is what gives way. */}
        <span className="flex-none whitespace-nowrap tabular-nums">{engineLine(engine)}</span>
      </div>
      {/* Always a line high, so both cards match whatever they have to say. */}
      <div className="h-[22px] truncate pl-4 text-[16px] leading-[22px] text-sub">{engine.running ? (engine.model ?? "") : ""}</div>
    </div>
  );
}

/** The Stats screen: the PC, what it is made of, and the engines on it, above the mini player. */
export function StatsScreen({ stats, media, actions, pcOn, link, linkReason, staleSec, open }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const hidden = [
    gpus.more > 0 ? moreOf(gpus.more, "GPU") : "",
    engines.more > 0 ? moreOf(engines.more, "engine") : "",
  ].filter(Boolean);
  // Readings that stopped coming: how long ago matters more than what there is no room for.
  const note = lastSeen(staleSec) || hidden.join(" · ");
  const noEngines = enginesLine(stats);
  const cards: Card[] = [
    { label: "CPU", value: percent(stats.cpuLoad), detail: cpuDetail(stats), history: stats.cpuHistory, loaded: busy(stats.cpuLoad) },
    { label: "RAM", value: amount(stats.ramUsedGb), unit: "GB", detail: ramDetail(stats), history: stats.ramHistory },
    ...gpus.shown.map((gpu) => ({
      label: shortGpuName(gpu.name),
      value: percent(gpu.load),
      // The temperature has its own, bigger place on the card, so the line below leaves it out.
      temp: temperature(gpu),
      detail: gpuDetail({ ...gpu, tempC: undefined }, { withWatts: true }),
      history: gpu.history,
      warm: tooWarm(gpu.tempC),
      loaded: busy(gpu.load),
    })),
  ];

  return (
    <div className="relative h-full px-7 pt-2.5">
      {/* line-height: normal, as the prototype has it, so each line sits where the picture does. */}
      <div className="leading-[normal]">
        <div className="mt-1 mb-2.5 flex items-center justify-between gap-3 overflow-hidden">
          {/* A long PC name is cut before the place where the buddy stands. */}
          <div className="max-w-[340px] min-w-0 truncate text-[22px] font-extrabold tracking-[-0.5px]">{pcName(stats.pc)}</div>
          {note && <span className="shrink-0 text-[15px] font-bold text-sub">{note}</span>}
        </div>
        {/* The buddy stands on top of the cards, in the gap between two tabs, so it covers no reading. */}
        <div data-buddy-spot data-buddy-at="above" data-buddy-shift={0.51} className="grid gap-[10px]" style={{ gridTemplateColumns: `repeat(${cards.length}, minmax(0, 1fr))` }}>
          {cards.map((card, index) => (
            <StatCard key={`${card.label}-${index}`} {...card} />
          ))}
        </div>
        <div className="mt-2.5 grid auto-cols-fr grid-flow-col gap-[10px]">
          {engines.shown.map((engine, index) => (
            <EngineCard key={`${engine.name}-${index}`} engine={engine} />
          ))}
          {noEngines && <div className="flex h-[75px] items-center rounded-[10px] border border-fg/6 bg-card px-[14px] text-[16px] font-bold text-sub shadow-card">{noEngines}</div>}
        </div>
      </div>
      <MiniPlayer
        media={media}
        onToggle={() => actions.togglePlay()}
        actions={actions}
        onOpen={open ? () => open("now") : undefined}
        away={awayLine({ pcOn, link, linkReason }, stats.pc)}
      />
    </div>
  );
}
