import type { Media, Stats } from "../data/types";
import { Placeholder } from "./Placeholder";

/** The Stats screen. Not built yet: see tickets/. */
export function StatsScreen({ stats: _stats, media: _media }: { stats: Stats; media: Media }) {
  return <Placeholder name="Stats" />;
}
