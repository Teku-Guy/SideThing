import type { MouseEvent } from "react";
import type { DeckTile } from "../data/types";
import type { Actions } from "../state/actions";

/**
 * What a deck tile's button needs so that a tile which asks for a hold can be held: spread it
 * onto the button, `<button {...holdProps(tile, actions)}>`. For a tile that needs no hold it
 * is empty, so it is safe on every tile. The hold starts when a finger or the mouse goes down
 * and ends when it comes up, slides off, or the touch is taken away. `useHold` also hears all of
 * that from the window, so a hold ends even when this button is gone by then. A finger that goes
 * down here is there to hold, so moving it is never a swipe to another screen.
 */
export function holdProps(tile: Pick<DeckTile, "id" | "hold">, actions: Pick<Actions, "holdStart" | "holdEnd">) {
  if (!tile.hold) return {};
  return {
    "data-no-swipe": true,
    onPointerDown: () => actions.holdStart(tile.id),
    onPointerUp: () => actions.holdEnd(),
    onPointerLeave: () => actions.holdEnd(),
    onPointerCancel: () => actions.holdEnd(),
    // A long press on a touch screen would otherwise open the browser's own menu.
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
  };
}
