import { MiniPlayer } from "../components/MiniPlayer";
import type { Media, Pomodoro } from "../data/types";
import { Placeholder } from "./Placeholder";

/** The Pomodoro screen. The timer is ticket 003; this places the now playing bar at the bottom. */
export function PomodoroScreen({ pomodoro: _pomodoro, media }: { pomodoro: Pomodoro; media: Media }) {
  return (
    <div className="relative h-full">
      <div className="h-full px-7 pt-2.5 pb-16">
        <Placeholder name="Pomodoro" />
      </div>
      <MiniPlayer media={media} />
    </div>
  );
}
