import type { Media } from "../data/types";
import { Placeholder } from "./Placeholder";

/** The Now playing screen. Not built yet: see tickets/. */
export function NowPlayingScreen({ media: _media }: { media: Media }) {
  return <Placeholder name="Now playing" />;
}
