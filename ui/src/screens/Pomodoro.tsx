import type { Media, Pomodoro } from "../data/types";
import { Placeholder } from "./Placeholder";

/** The Pomodoro screen. Not built yet: see tickets/. */
export function PomodoroScreen({ pomodoro: _pomodoro, media: _media }: { pomodoro: Pomodoro; media: Media }) {
  return <Placeholder name="Pomodoro" />;
}
