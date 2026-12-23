import type { Media, Deck } from "../data/types";
import { Placeholder } from "./Placeholder";

/** The Deck screen. Not built yet: see tickets/. */
export function DeckScreen({ deck: _deck, media: _media }: { deck: Deck; media: Media }) {
  return <Placeholder name="Deck" />;
}
