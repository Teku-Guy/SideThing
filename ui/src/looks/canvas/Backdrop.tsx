import { useState } from "react";

/**
 * The light round the sun, or the moon, that drifts very slowly over Canvas's picture. The picture
 * itself is the stage's background and never moves. Nothing is drawn here unless motion.css moves
 * it: not at the lite effects level, on a page held still, or for someone who wants less motion.
 */
export function Backdrop() {
  // Timed from when the page opened, so the light does not jump when it is drawn again.
  const [animationDelay] = useState(() => `${-Math.round(performance.now())}ms`);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <i data-canvas-glow style={{ animationDelay }} className="absolute inset-0 hidden" />
    </div>
  );
}
