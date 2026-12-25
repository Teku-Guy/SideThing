import { ProgressBar } from "../../components/ProgressBar";
import {
  amount,
  busiest,
  cpuDetail,
  engineLine,
  enginesToShow,
  gpuDetail,
  gpusToShow,
  loadShare,
  ramDetail,
  ramPercent,
  shortGpuName,
  temperature,
  tooWarm,
  whole,
} from "../../data/stats";
import type { Engine, Gpu, Media } from "../../data/types";
import { hasTrack } from "../../data/media";
import { enginesLine, lastSeen, moreOf, PAUSED, UNKNOWN } from "../../data/words";
import type { ScreenProps } from "../registry";

/** One column of the row: a name, a big figure, a hairline bar, and one line about it. */
interface Gauge {
  label: string;
  /** The big figure on its own, without the small sign after it. */
  value: string;
  /** The sign after the figure, smaller and dim, such as the "%" on a load. */
  unit?: string;
  /** 0 to 1, for the bar under the figure. */
  share: number;
  /** What the bar measures, read out by a screen reader. */
  barLabel: string;
  detail: string;
  /** A temperature that is too high. It stands before the detail, in the warning colour. */
  hot?: string;
}

/** A load and its sign. One that is not known has no sign. */
function load(value: number | undefined): Pick<Gauge, "value" | "unit" | "share"> {
  const figure = whole(value);
  return { value: figure, unit: figure === UNKNOWN ? undefined : "%", share: loadShare(value) };
}

/** One column of the row of readings. Mono fills nothing: type, a bar, and space. */
function GaugeColumn({ gauge, size, buddy }: { gauge: Gauge; size: string; buddy: boolean }) {
  return (
    <div className="min-w-0" data-buddy-spot={buddy || undefined} data-buddy-at="above" data-buddy-shift={0.7}>
      <div className="truncate text-[14px] font-semibold tracking-[1.8px] text-sub uppercase">{gauge.label}</div>
      <div className={`truncate leading-[1.2] font-light tabular-nums ${size}`}>
        {gauge.value}
        {gauge.unit && <span className="text-[26px] tracking-normal text-sub">{gauge.unit}</span>}
      </div>
      <ProgressBar value={gauge.share} label={gauge.barLabel} hairline className="mt-2 mb-3" />
      <div className="truncate text-[15px] tabular-nums text-sub">
        {gauge.hot && <span className="font-semibold text-warn">{gauge.hot}</span>}
        {gauge.detail}
      </div>
    </div>
  );
}

/** One engine, in a line of its own: its name, what it is running, and what it is doing on the right. */
function EngineLine({ engine }: { engine: Engine }) {
  return (
    <div className={`flex min-w-0 items-baseline gap-x-2.5 text-[18px] font-medium ${engine.running ? "" : "text-sub"}`}>
      {/* The model gives way first, then the name; the rate beside them is always read whole. */}
      <span className="max-w-[55%] flex-none truncate">{engine.name}</span>
      <span className="min-w-0 flex-1 truncate text-sub">{engine.running ? (engine.model ?? "") : ""}</span>
      <span className="flex-none whitespace-nowrap tabular-nums">{engineLine(engine)}</span>
    </div>
  );
}

/** A GPU's line. Only a temperature that is too high is coloured: a busy GPU is not a hot one. */
function gpuLine(gpu: Gpu): Pick<Gauge, "detail" | "hot"> {
  if (!tooWarm(gpu.tempC)) return { detail: gpuDetail(gpu) };
  const rest = gpuDetail({ ...gpu, tempC: undefined });
  return { hot: temperature(gpu), detail: rest === UNKNOWN ? "" : ` · ${rest}` };
}

/** What the music is doing, because a press of the dial plays and pauses it here too. */
function MusicLine({ media }: { media: Media }) {
  return (
    <div className="absolute inset-x-12 top-2 flex gap-2 text-[14px] text-sub">
      <span className="flex-none font-semibold text-soft">{media.playing ? "Playing" : PAUSED}</span>
      <span className="min-w-0 truncate">{media.title}</span>
    </div>
  );
}

/**
 * Mono's Stats screen: up to four readings in a row, then the engines under a hairline.
 * The row of readings holds the middle of the space above the engines.
 */
export function Stats({ stats, media, staleSec }: ScreenProps) {
  const gpus = gpusToShow(stats);
  const engines = enginesToShow(stats);
  const gauges: Gauge[] = [
    { label: "CPU", ...load(stats.cpuLoad), barLabel: "CPU load", detail: cpuDetail(stats) },
    {
      label: "RAM",
      value: amount(stats.ramUsedGb),
      share: loadShare(ramPercent(stats)),
      barLabel: "Memory used",
      detail: ramDetail(stats),
    },
    ...gpus.shown.map((gpu) => ({
      label: shortGpuName(gpu.name),
      ...load(gpu.load),
      barLabel: `${gpu.name} load`,
      ...gpuLine(gpu),
    })),
  ];
  // One size for the whole row: a figure such as "128.4" makes them all a step smaller.
  const longest = Math.max(...gauges.map((gauge) => `${gauge.value}${gauge.unit ?? ""}`.length));
  const size = longest > 4 ? "text-[54px] tracking-[-2px]" : "text-[74px] tracking-[-3.5px]";
  const buddyAt = busiest(stats);
  const hidden = [gpus.more > 0 && moreOf(gpus.more, "GPU"), engines.more > 0 && moreOf(engines.more, "engine")].filter(Boolean).join(" · ");
  const noEngines = enginesLine(stats);

  return (
    <div className="relative flex h-full flex-col px-12">
      {hasTrack(media) && <MusicLine media={media} />}
      <div className="my-auto grid gap-[28px]" style={{ gridTemplateColumns: `repeat(${gauges.length}, minmax(0, 1fr))` }}>
        {gauges.map((gauge, index) => (
          <GaugeColumn key={index} gauge={gauge} size={size} buddy={index === buddyAt} />
        ))}
      </div>
      <div className="flex gap-[28px] border-t border-rule pt-[18px]">
        {engines.shown.map((engine, index) => (
          <div key={index} className="min-w-0 flex-1">
            <EngineLine engine={engine} />
          </div>
        ))}
        {noEngines && <div className="text-[18px] font-medium text-sub">{noEngines}</div>}
      </div>
      {/* Always there, so the readings stand in the same place whether something is hidden or not. */}
      <div className="h-[34px] flex-none pt-1.5 text-right text-[14px] leading-5 text-sub">{lastSeen(staleSec) || hidden}</div>
    </div>
  );
}
