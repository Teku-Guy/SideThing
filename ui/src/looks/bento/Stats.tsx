import { Placeholder } from "../../components/Placeholder";
import type { Media, Stats as StatsData } from "../../data/types";
import type { Actions } from "../../state/actions";

/** Bento's Stats screen. Not built yet: see tickets/. */
export function Stats({ stats: _stats, media: _media, actions: _actions }: { stats: StatsData; media: Media; actions: Actions }) {
  return <Placeholder name="Stats" />;
}
