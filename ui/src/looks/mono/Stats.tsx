import { Placeholder } from "../../components/Placeholder";
import type { Media, Stats as StatsData } from "../../data/types";

/** Mono's Stats screen. Not built yet: see tickets/. */
export function Stats({ stats: _stats, media: _media }: { stats: StatsData; media: Media }) {
  return <Placeholder name="Stats" />;
}
