import { CoverArt } from "../../components/CoverArt";
import { PlayingBars } from "../../components/PlayingBars";
import { ProgressBar } from "../../components/ProgressBar";
import { Sparkline } from "../../components/Sparkline";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import type { Engine, Pomodoro } from "../../data/types";
import type { ScreenProps } from "../registry";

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

/** How hard a GPU has to work before its history is drawn in the warning colour. */
const HOT = 85;

/** The bento card: a rounded panel with a hairline edge and this look's lift. */
const CARD = "min-w-0 overflow-hidden rounded-look border border-fg/6 bg-card shadow-card";

/** One card in the big row: a figure, a line about it, and its recent history edge to edge. */
function StatCard({
  label,
  value,
  unit,
  detail,
  history,
  fill,
  busiest,
}: {
  label: string;
  value: string;
  /** A small word after the figure, such as "GB". */
  unit?: string;
  detail: string;
  history: number[];
  /** The history's colour: the accent, the done colour, or the warning one. */
  fill: "acc" | "ok" | "warn";
  /** The buddy stands on the history of the card that is working hardest. */
  busiest: boolean;
}) {
  return (
    <div
      className={`${CARD} flex flex-col px-[14px] pt-[14px]`}
    >
      <div className="truncate text-[14px] font-bold uppercase tracking-[1.2px] text-sub">
        {label}
      </div>
      {/* The figure is short and never cut; the label and the line about it give way. */}
      <div className="mt-[4px] text-[32px] font-extrabold leading-[1.1] tracking-[-1px] whitespace-nowrap tabular-nums">
        {value}
        {unit && <span className="text-[16px] tracking-normal text-sub">{` ${unit}`}</span>}
      </div>
      <div className="truncate text-[14px] text-sub">{detail}</div>
      {/* The history sits at the bottom and runs edge to edge over the card's padding. */}
      <div data-buddy-spot={busiest || undefined} data-buddy-at="above" className="mx-[-14px] mt-auto">
        <Sparkline history={history} fill={fill} className="block h-[120px] w-full" />
      </div>
    </div>
  );
}

/** One engine: a dot that says if it runs, what it is doing now, and what it is running. */
function EngineCard({ engine }: { engine: Engine }) {
  const rate = engine.tokensPerSec;
  const value = !engine.running
    ? "Off"
    : rate !== undefined && Number.isFinite(rate)
      ? `${amount(rate)} tok/s`
      : "Running";
  return (
    <div className={`${CARD} px-4 py-3${engine.running ? "" : " text-sub"}`}>
      <div className="flex items-center gap-[7px] text-[14px] font-bold uppercase tracking-[1.2px] text-sub">
        <span
          aria-hidden="true"
          className={`size-[7px] flex-none rounded-full ${engine.running ? "bg-ok" : "bg-idle"}`}
        />
        <span className="min-w-0 truncate">{engine.name}</span>
      </div>
      {/* The value is short and never cut: the name above it is what gives way. */}
      <div className="mt-[5px] text-[22px] font-extrabold leading-[1.1] tracking-[-1px] whitespace-nowrap tabular-nums">
        {value}
      </div>
      <div className="mt-[2px] truncate text-[14px] text-sub">
        {engine.running ? (engine.model ?? "") : "Not running"}
      </div>
    </div>
  );
}

/** A card with a little of Now playing: tapping it plays or pauses, as the mini player does. */
function NowPlayingCard({ media, actions }: Pick<ScreenProps, "media" | "actions">) {
  return (
    <button
      type="button"
      onClick={() => actions.togglePlay()}
      className={`${CARD} flex items-center gap-3 py-3 pl-3 pr-4 text-left`}
    >
      <CoverArt className="size-12 flex-none rounded-[10px]" />
      <span className="min-w-0 flex-1 leading-[1.3]">
        <b className="block truncate text-[15px] font-bold">{media.title}</b>
        <span className="block truncate text-[14px] text-sub">{media.artist}</span>
      </span>
      <PlayingBars fill="ok" className="flex-none" />
    </button>
  );
}

/** A card with a little of Pomodoro: the time left on the running block and how far in it is. */
function FocusCard({ pomodoro }: { pomodoro: Pomodoro }) {
  const blocks = Array.isArray(pomodoro.blocks) ? pomodoro.blocks : [];
  const block = blocks[pomodoro.current] ?? blocks[0];
  const totalSec = block ? reading(block.minutes) * 60 : 0;
  return (
    <div className={`${CARD} px-4 py-3`}>
      <div className="truncate text-[14px] font-bold uppercase tracking-[1.2px] text-sub">
        Focus
      </div>
      <div className="mt-[4px] text-[26px] font-extrabold leading-[1.1] tracking-[-1px] whitespace-nowrap tabular-nums">
        {timeLeft(pomodoro.leftSec)}
      </div>
      <ProgressBar
        value={elapsedShare(totalSec, pomodoro.leftSec)}
        label="Focus block progress"
        fill="acc"
        className="mt-2"
      />
    </div>
  );
}

/**
 * Bento's Stats screen: a tray of cards. The big row is the machine — CPU, memory, one card
 * per GPU, each with its recent history. The bottom row is the engines, a little of Now
 * playing, and a little of the Pomodoro timer.
 */
export function Stats({ stats, media, pomodoro, actions }: ScreenProps) {
  // The screen has room for four big cards and two engines. More than that is a design that
  // does not exist yet, so the extra ones are left off instead of running past the cards.
  const gpus = (Array.isArray(stats.gpus) ? stats.gpus : []).slice(0, 2);
  const engines = (Array.isArray(stats.engines) ? stats.engines : []).slice(0, 2);
  const threads = Math.round(reading(stats.cpuThreads));
  // One card for the CPU, one for the memory, then one per GPU: the prototype's row of four.
  const cards = [
    {
      label: "CPU",
      value: percent(stats.cpuLoad),
      detail: `${threads} ${threads === 1 ? "thread" : "threads"}`,
      history: stats.cpuHistory,
      fill: "ok" as const,
    },
    {
      label: "RAM",
      value: amount(stats.ramUsedGb),
      unit: "GB",
      detail: `of ${amount(stats.ramTotalGb)} GB`,
      history: stats.ramHistory,
      fill: "acc" as const,
    },
    ...gpus.map((gpu) => ({
      label: gpu.name,
      value: percent(gpu.load),
      detail: `${amount(gpu.usedGb)} of ${amount(gpu.totalGb)} GB · ${Math.round(reading(gpu.watts))} W`,
      history: gpu.history,
      fill: (reading(gpu.load) >= HOT ? "warn" : "acc") as "warn" | "acc",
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
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-[10px] px-6 pt-2.5 pb-3.5 leading-[normal]">
      <div className="grid min-h-0 grid-cols-4 gap-[10px]">
        {cards.map((card, index) => (
          <StatCard key={`${card.label}-${index}`} {...card} busiest={index === busiest} />
        ))}
      </div>
      <div className="grid min-h-0 grid-cols-[1fr_1fr_1.5fr_1fr] gap-[10px]">
        {engines.map((engine, index) => (
          <EngineCard key={`${engine.name}-${index}`} engine={engine} />
        ))}
        <NowPlayingCard media={media} actions={actions} />
        <FocusCard pomodoro={pomodoro} />
      </div>
    </div>
  );
}
