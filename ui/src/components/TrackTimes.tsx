import { longClock } from "../data/media";
import type { Media } from "../data/types";
import type { Focus } from "../focus";
import type { Actions } from "../state/actions";
import { ScrubZone } from "./ScrubZone";

/**
 * The row under a track bar: where the track is on the left, how long it is on the right, and the
 * `ScrubZone` over both and the bar above, so a tap or a drag there moves through the track. Put it
 * straight after the bar. `className` is the row's type and its distance from the bar, `time` is
 * added to each of the two times, `zone` says how far the touch area reaches, and `hint` places
 * "Turn to scrub" when the middle of the row is not the place for it.
 */
export function TrackTimes({
  media,
  actions,
  focus,
  className,
  time,
  zone = "-inset-x-2 -top-7 -bottom-2",
  hint,
}: {
  media: Pick<Media, "positionSec" | "durationSec">;
  actions: Pick<Actions, "scrubStart" | "seekBy">;
  focus?: Focus;
  className: string;
  time?: string;
  zone?: string;
  hint?: string;
}) {
  return (
    <div className={`relative flex justify-between tabular-nums ${className}`}>
      <span className={time}>{longClock(media.positionSec)}</span>
      <span className={time}>{longClock(media.durationSec)}</span>
      <ScrubZone actions={actions} focus={focus} positionSec={media.positionSec} durationSec={media.durationSec} className={zone} hint={hint} />
    </div>
  );
}
