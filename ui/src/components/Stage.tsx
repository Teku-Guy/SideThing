import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { Settings } from "../settings";

export const STAGE_W = 800;
export const STAGE_H = 480;

/**
 * The Car Thing's screen: always laid out at 800x480, then scaled to fit the window.
 * It also carries the look, mode and effects level that every component styles from, and
 * `data-frozen` on a page held still for a screenshot, where nothing may move. With `artTint`, the
 * colour of the cover that plays, it sets `--st-art` and `data-art-tint` for the looks that use it, and `--st-art-url`, the cover itself,
 * for a look that paints the whole screen with it.
 */
export function Stage({ settings, frozen = false, artTint, artUrl, children }: { settings: Settings; frozen?: boolean; artTint?: string | null; artUrl?: string; children: ReactNode }) {
  // `snug` is a window a pixel short of full size: drawn at full size from the top left corner,
  // because centring it would put every edge on a half pixel.
  const [{ scale, snug }, setFit] = useState({ scale: 1, snug: false });
  useEffect(() => {
    const root = document.documentElement;
    const fit = () => {
      const scale = Math.min(root.clientWidth / STAGE_W, root.clientHeight / STAGE_H);
      // The Car Thing's browser reports 799 by 479. Scaling by a fraction of a percent only
      // blurs every edge, so a window that is within a hundredth of full size is drawn at full
      // size and loses a pixel at the right and bottom instead.
      const snug = scale > 0.99 && scale < 1;
      setFit({ scale: snug ? 1 : scale, snug });
    };
    fit();
    // An observer, not the resize event: it also fires when the window gets its size late.
    const watch = new ResizeObserver(fit);
    watch.observe(root);
    return () => watch.disconnect();
  }, []);
  return (
    <div className={`grid h-full overflow-hidden ${snug ? "place-items-start" : "place-items-center"}`}>
      <div
        data-stage
        data-look={settings.look}
        data-mode={settings.mode}
        data-fx={settings.effects}
        data-screen={settings.screen}
        data-frozen={frozen || undefined}
        data-art-tint={artTint ? "" : undefined}
        className="relative grid shrink-0 grid-cols-[minmax(0,1fr)] grid-rows-[52px_428px] overflow-hidden bg-bk font-look text-fg antialiased"
        // pan-y: a sideways drag is ours (a swipe between screens), not the browser's to scroll with.
        // --st-art is the colour of the cover that plays, for the looks that light the screen with it.
        style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${scale})`, backgroundImage: "var(--st-wash)", touchAction: "pan-y", ...(artTint && { "--st-art": artTint }), ...(artTint && artUrl && { "--st-art-url": `url("${artUrl}")` }) } as CSSProperties}
      >
        {children}
      </div>
    </div>
  );
}
