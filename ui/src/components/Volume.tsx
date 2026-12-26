import type { Media } from "../data/types";
import { volumeText } from "../data/media";
import { Icon } from "./Icon";
import { hasVolume, volumeLabel } from "./lines";
import { ProgressBar } from "./ProgressBar";

type Level = Pick<Media, "volume" | "volumeKnown">;

/**
 * The volume as something to read: a speaker and the level, "65%", or "–" when nobody has said
 * what it is. The dial sets the volume, so this is a figure and not a bar that asks to be touched.
 * `className` lays the two out and sizes the speaker, `figure` is the level's own type, and `icon`
 * sizes the speaker apart from the rest.
 */
export function VolumeFigure({ media, className, figure, icon }: { media: Level; className: string; figure?: string; icon?: string }) {
  return (
    <span role="img" aria-label={volumeLabel(media)} className={className}>
      <Icon name="vol" className={icon} />
      <span className={figure}>{volumeText(media)}</span>
    </span>
  );
}

/**
 * The volume as a speaker and a short bar, for a look that draws one. It gives the two with no
 * element around them. `bar` is the bar's width. A volume that is not known has no bar: "–" stands
 * in its place, as wide, in the type `unknown` says.
 */
export function VolumeBar({ media, bar, unknown, thick }: { media: Level; bar: string; unknown: string; thick?: boolean }) {
  return (
    <>
      <Icon name="vol" />
      {hasVolume(media) ? (
        <ProgressBar value={media.volume} label="Volume" thick={thick} className={bar} />
      ) : (
        <span role="img" aria-label={volumeLabel(media)} className={`${bar} ${unknown}`}>
          {volumeText(media)}
        </span>
      )}
    </>
  );
}
