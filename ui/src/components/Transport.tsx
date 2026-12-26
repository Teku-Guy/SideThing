import type { Media } from "../data/types";
import { isLive } from "../data/media";
import type { Actions } from "../state/actions";
import { Icon } from "./Icon";

/**
 * The five controls of Now playing, in their order: back 10 seconds, previous, play or pause, next,
 * forward 10 seconds. It draws the buttons only, with no element around them, so a look lays them
 * out in its own row and says how each kind looks: `jump` for the two jumps, `step` for previous
 * and next, `play` for the one in the middle. The names a screen reader hears are the same on every look.
 *
 * A live stream has nothing to jump through. `whenLive` says what becomes of the two jumps then:
 * `"gone"` leaves them out, `"room"` keeps an empty place as big as a step, and `"unseen"` keeps
 * the button's own place but hides it.
 */
export function Transport({
  media,
  actions,
  jump,
  step,
  play,
  tint = true,
  tintPlay = false,
  whenLive = "gone",
}: {
  media: Pick<Media, "playing" | "durationSec">;
  actions: Pick<Actions, "seekBy" | "previousTrack" | "nextTrack" | "togglePlay">;
  jump: string;
  step: string;
  play: string;
  /** The shared press tint on the jumps and steps. A look whose buttons have a fill of their own turns it off. */
  tint?: boolean;
  /** The press tint on play too, for a look whose play button has no fill. */
  tintPlay?: boolean;
  whenLive?: "gone" | "room" | "unseen";
}) {
  const live = isLive(media);
  const press = tint ? "tint" : undefined;
  const jumpBy = (seconds: number, name: string, text: string) => {
    if (live && whenLive === "gone") return null;
    if (live && whenLive === "room") return <span className={step} />;
    return (
      <button type="button" aria-label={name} onClick={() => actions.seekBy(seconds)} data-press={press} className={live ? `${jump} invisible` : jump}>
        {text}
      </button>
    );
  };
  return (
    <>
      {jumpBy(-10, "Back 10 seconds", "−10")}
      <button type="button" aria-label="Previous" onClick={() => actions.previousTrack()} data-press={press} className={step}>
        <Icon name="prev" />
      </button>
      <button
        type="button"
        aria-label={media.playing ? "Pause" : "Play"}
        onClick={() => actions.togglePlay()}
        data-press={tintPlay ? "tint" : undefined}
        className={play}
      >
        <Icon name={media.playing ? "pause" : "play"} />
      </button>
      <button type="button" aria-label="Next" onClick={() => actions.nextTrack()} data-press={press} className={step}>
        <Icon name="next" />
      </button>
      {jumpBy(10, "Forward 10 seconds", "+10")}
    </>
  );
}
