import { Placeholder } from "../../components/Placeholder";
import type { Deck as DeckData, Media } from "../../data/types";

/** Mono's Deck screen. Not built yet: see tickets/. */
export function Deck({ deck: _deck, media: _media }: { deck: DeckData; media: Media }) {
  return <Placeholder name="Deck" />;
}
