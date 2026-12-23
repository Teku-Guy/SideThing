import { Placeholder } from "../../components/Placeholder";
import type { Media } from "../../data/types";
import type { Actions } from "../../state/actions";

/** Vinyl's Now playing screen. Not built yet: see tickets/. */
export function NowPlaying({ media: _media, actions: _actions }: { media: Media; actions: Actions }) {
  return <Placeholder name="Now playing" />;
}
