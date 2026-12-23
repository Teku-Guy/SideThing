import { useEffect, useState, type ReactNode } from "react";
import type { Settings } from "../settings";

export const STAGE_W = 800;
export const STAGE_H = 480;

/**
 * The Car Thing's screen: always laid out at 800x480, then scaled to fit the window.
 * It also carries the look, mode and effects level that every component styles from.
 */
export function Stage({ settings, children }: { settings: Settings; children: ReactNode }) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const root = document.documentElement;
    const fit = () => setScale(Math.min(root.clientWidth / STAGE_W, root.clientHeight / STAGE_H));
    fit();
    // An observer, not the resize event: it also fires when the window gets its size late.
    const watch = new ResizeObserver(fit);
    watch.observe(root);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="grid h-full place-items-center">
      <div
        data-stage
        data-look={settings.look}
        data-mode={settings.mode}
        data-fx={settings.effects}
        data-screen={settings.screen}
        className="relative grid shrink-0 grid-cols-[minmax(0,1fr)] grid-rows-[52px_428px] overflow-hidden bg-bk font-look text-fg antialiased"
        style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${scale})`, backgroundImage: "var(--st-wash)" }}
      >
        {children}
      </div>
    </div>
  );
}
