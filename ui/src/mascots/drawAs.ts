import { drawMascot, type MascotState } from "./engine";
import type { Variant } from "./flipbook";
import { MASCOTS, type MascotId } from "./registry";

/**
 * A mascot's drawing in a state, or in a variant of it. `worried` is the hot drawing without the
 * class that turns it red, and with one of its own that turns the brows over (mascots.css).
 */
export function drawAs(kind: MascotId, state: MascotState, size: number, id: string, variant?: Variant): string {
  const markup = drawMascot(MASCOTS[kind], kind, state, size, id);
  return variant === "worried" && state === "hot" ? markup.replace('class="cn cn-hot ', 'class="cn cn-idle cn-worried ') : markup;
}
