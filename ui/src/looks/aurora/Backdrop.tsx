import { useState } from "react";

/**
 * Aurora's sky: three large soft lights behind every screen. Their colours are tokens, so the
 * look can shift them per screen and for light mode. They sit under everything else in the stage.
 * motion.css drifts them at the rich effects level, and draws them without a blur at the lite one.
 */
export function Backdrop() {
  // The drift is timed from when the page opened, not from when the sky was drawn, so the lights
  // are where they would have been when the sky comes back from behind the buddy home.
  const [animationDelay] = useState(() => `${-Math.round(performance.now())}ms`);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <i data-aurora-light="1" style={{ animationDelay }} className="absolute -left-[90px] -top-[70px] h-[360px] w-[420px] rounded-full bg-blob-1 opacity-(--st-blob-opacity) blur-[70px]" />
      <i data-aurora-light="2" style={{ animationDelay }} className="absolute -bottom-[130px] -right-[110px] h-[400px] w-[460px] rounded-full bg-blob-2 opacity-(--st-blob-opacity) blur-[70px]" />
      <i data-aurora-light="3" style={{ animationDelay }} className="absolute -top-[150px] right-[60px] h-[280px] w-[320px] rounded-full bg-blob-3 opacity-(--st-blob-3-opacity) blur-[70px]" />
    </div>
  );
}
