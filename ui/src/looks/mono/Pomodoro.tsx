import { Placeholder } from "../../components/Placeholder";
import type { Media, Pomodoro as PomodoroData } from "../../data/types";

/** Mono's Pomodoro screen. Not built yet: see tickets/. */
export function Pomodoro({ pomodoro: _pomodoro, media: _media }: { pomodoro: PomodoroData; media: Media }) {
  return <Placeholder name="Pomodoro" />;
}
