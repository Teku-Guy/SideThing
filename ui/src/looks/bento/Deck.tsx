import { CoverArt } from "../../components/CoverArt";
import { Icon } from "../../components/Icon";
import { PlayingBars } from "../../components/PlayingBars";
import { ProgressBar } from "../../components/ProgressBar";
import { holdProps } from "../../moments/holdProps";
import { elapsedShare, timeLeft } from "../../data/pomodoro";
import type { Deck as DeckData, Media, Pomodoro, Stats } from "../../data/types";
import type { Focus } from "../../focus";
import type { Actions } from "../../state/actions";

/** How many squares the look paints, so a longer deck wraps round instead of losing them. */
const SQUARES = 8;

/** The glyph colour per square, as whole class names so the build can see them. */
const INKS = [
  "text-tile-1-ink",
  "text-tile-2-ink",
  "text-tile-3-ink",
  "text-tile-4-ink",
  "text-tile-5-ink",
  "text-tile-6-ink",
  "text-tile-7-ink",
  "text-tile-8-ink",
] as const;

/** The tile's square: the colour at 18% over the card, from the look's tile tokens, in tile order. */
function tintOf(index: number): string {
  const wanted = Number.isFinite(index) ? Math.trunc(index) : 0;
  const slot = (Math.max(0, wanted) % SQUARES) + 1;
  return `var(--st-tile-${slot})`;
}

function inkOf(index: number): string {
  const wanted = Number.isFinite(index) ? Math.trunc(index) : 0;
  return INKS[Math.max(0, wanted) % SQUARES] ?? INKS[0] ?? "";
}

/** A load from the stats, as the card reads it: never negative, never over a hundred, 0 if odd. */
function loadPercent(load: number | undefined): number {
  return Number.isFinite(load) ? Math.max(0, Math.min(100, Math.round(load as number))) : 0;
}

/** One bento tile: a tinted square with its glyph, the name under it, and a line for the hold. */
function Tile({
  tile,
  index,
  onRun,
  actions,
  focused,
}: {
  tile: DeckData["tiles"][number];
  index: number;
  onRun?: () => void;
  actions: Actions;
  focused: boolean;
}) {
  // The tick means this tile has run, and says so in words a screen reader hears, because the
  // prototype shows only the dot. A tile that needs a full hold never runs on a plain press: it
  // runs once the hold lasts.
  const done = Boolean(tile.result && tile.result.trim() !== "");
  return (
    <button
      type="button"
      onClick={tile.hold ? undefined : onRun}
      {...holdProps(tile, actions)}
      data-focus={focused || undefined}
      className="relative flex min-w-0 flex-col justify-between overflow-hidden rounded-look border border-fg/6 bg-card p-4 text-left text-[16px] font-bold leading-[1.2] shadow-card outline-offset-2 outline-acc data-focus:outline-3"
    >
      {done && (
        <span
          role="img"
          aria-label={tile.result}
          className="absolute right-3.5 top-3.5 grid size-[22px] place-items-center rounded-full bg-ok text-[15px] text-black"
        >
          <Icon name="check" />
        </span>
      )}
      <span
        aria-hidden="true"
        className={`grid size-[52px] place-items-center rounded-[16px] text-[26px] ${inkOf(index)}`}
        style={{ backgroundImage: tintOf(index) }}
      >
        <Icon name={tile.icon} />
      </span>
      {/* The tick has the top corner, so the buddy stands on the name, under the tick. */}
      <span className="min-w-0" data-buddy-spot={done || undefined} data-buddy-at="above" data-buddy-shift={0.9}>
        <span className="line-clamp-2">{tile.label}</span>
        {tile.hold && <span className="block truncate text-[14px] font-medium text-sub">Hold to run</span>}
      </span>
    </button>
  );
}

/**
 * Bento's Deck screen: a tray of rounded cards. Eight tiles in a four-by-two grid over three
 * small cards — what is playing, the block that is running, and the first GPU.
 */
export function Deck({
  deck,
  media,
  pomodoro,
  stats,
  actions,
  focus,
}: {
  deck: DeckData;
  media: Media;
  pomodoro: Pomodoro;
  stats: Stats;
  actions: Actions;
  focus?: Focus;
}) {
  const tiles = Array.isArray(deck.tiles) ? deck.tiles : [];
  // The grid has room for eight tiles. More than that is a page that does not exist yet, so the
  // extra ones are left off instead of pushing the small cards out of the way.
  const shown = tiles.slice(0, SQUARES);
  // The running block; an index that is missing or past the end reads as no block, and its bar
  // then sits empty rather than measuring the wrong one.
  const blocks = Array.isArray(pomodoro.blocks) ? pomodoro.blocks : [];
  const block = Number.isInteger(pomodoro.current) ? blocks[pomodoro.current] : undefined;
  const elapsed = elapsedShare((block?.minutes ?? 0) * 60, pomodoro.leftSec);
  // The first GPU, if the machine has one; without it the card keeps its place with a zero.
  const gpus = Array.isArray(stats.gpus) ? stats.gpus : [];
  const gpu = gpus[0];
  const gpuLoad = loadPercent(gpu?.load);

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_92px] gap-2.5 overflow-hidden px-6 pb-3.5 pt-2.5">
      <div className="grid min-h-0 grid-cols-4 grid-rows-2 gap-2.5">
        {shown.map((tile, index) => (
          <Tile
            key={`${tile.id}-${index}`}
            tile={tile}
            index={index}
            onRun={() => actions.runTile(tile.id)}
            actions={actions}
            focused={focus?.index === index}
          />
        ))}
      </div>
      <div className="grid min-h-0 grid-cols-[1.5fr_1fr_1fr] gap-2.5">
        {/* A little of Now playing: the cover, the track, and the bars that mean it is playing. */}
        <div className="flex min-w-0 items-center gap-3 overflow-hidden rounded-look border border-fg/6 bg-card py-3 pl-3 pr-4 shadow-card">
          <CoverArt className="size-12 flex-none rounded-[10px]" />
          <div className="min-w-0 flex-1 leading-[1.3]">
            <b className="block truncate text-[15px]">{media.title}</b>
            <span className="block truncate pb-0.5 text-[14px] text-sub">{media.artist}</span>
          </div>
          <PlayingBars fill="ok" className="shrink-0" />
        </div>
        {/* A little of Pomodoro: the block that is running and how far through it we are. */}
        <div className="min-w-0 overflow-hidden rounded-look border border-fg/6 bg-card px-4 py-3 shadow-card">
          <div className="truncate text-[14px] font-bold uppercase tracking-[1.2px] text-sub">Focus</div>
          <div className="mt-1 truncate text-[26px] font-extrabold leading-[1.1] tracking-[-1px] tabular-nums">
            {timeLeft(pomodoro.leftSec)}
          </div>
          <ProgressBar value={elapsed} label="Block gone by" fill="acc" className="mt-2" />
        </div>
        {/* A little of Stats: the first GPU, hot enough to wear the warning colour. */}
        <div className="min-w-0 overflow-hidden rounded-look border border-fg/6 bg-card px-4 py-3 shadow-card">
          <div className="truncate text-[14px] font-bold uppercase tracking-[1.2px] text-sub">{gpu?.name}</div>
          <div className="mt-1 truncate text-[26px] font-extrabold leading-[1.1] tracking-[-1px] tabular-nums">
            {`${gpuLoad}%`}
          </div>
          <ProgressBar value={gpuLoad / 100} label={`${gpu?.name ?? "GPU"} load`} fill="warn" className="mt-2" />
        </div>
      </div>
    </div>
  );
}
