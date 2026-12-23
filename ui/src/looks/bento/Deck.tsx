import { Placeholder } from "../../components/Placeholder";
import type { Deck as DeckData, Media } from "../../data/types";
import type { Actions } from "../../state/actions";

/** Bento's Deck screen. Not built yet: see tickets/. */
export function Deck({ deck: _deck, media: _media, actions: _actions }: { deck: DeckData; media: Media; actions: Actions }) {
  return <Placeholder name="Deck" />;
}
