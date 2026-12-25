import { Icon } from "../components/Icon";
import type { Media } from "../data/types";
import { PAUSED } from "../data/words";

/** Says what a dial press did to the music on a screen that does not show the music: Stats. */
export function PlayNote({ media }: { media: Media }) {
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 top-[60px] z-20 flex justify-center">
      <div className="flex max-w-[480px] items-center gap-3 rounded-look border border-line bg-bk px-5 py-3 text-[18px] font-bold">
        <span aria-hidden="true" className="flex-none text-acc">
          <Icon name={media.playing ? "play" : "pause"} />
        </span>
        <span className="min-w-0 truncate">{`${media.playing ? "Playing" : PAUSED} · ${media.title}`}</span>
      </div>
    </div>
  );
}
