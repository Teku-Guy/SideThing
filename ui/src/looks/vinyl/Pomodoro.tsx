import { Placeholder } from "../../components/Placeholder";
import type { Media, Pomodoro as PomodoroData } from "../../data/types";
import type { Actions } from "../../state/actions";

/** Vinyl's Pomodoro screen. Not built yet: see tickets/. */
export function Pomodoro({ pomodoro: _pomodoro, media: _media, actions: _actions }: { pomodoro: PomodoroData; media: Media; actions: Actions }) {
  return <Placeholder name="Pomodoro" />;
}
