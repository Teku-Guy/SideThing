import { useEffect, useRef, useState, type ReactNode } from "react";

/** How long something takes to leave. `st-leave` in styles/motion.css takes as long. */
export const LEAVE_MS = 120;

/**
 * Lets a moment fade out. Wrap it and say whether it shows, in place of leaving it out:
 * `<Fade show={layers.volume}><VolumeOverlay … /></Fade>`. When `show` turns false, what was last
 * drawn stays for `LEAVE_MS` while it fades, can no longer be pressed or read out, and is then
 * taken away. It fades the elements marked `data-moment`, which every overlay's root is, and adds
 * no box of its own.
 */
export function Fade({ show, children }: { show: boolean; children?: ReactNode }) {
  const last = useRef<ReactNode>(null);
  const [gone, setGone] = useState(!show);
  if (show) last.current = children;
  useEffect(() => {
    if (show) {
      setGone(false);
      return;
    }
    const timer = setTimeout(() => {
      last.current = null;
      setGone(true);
    }, LEAVE_MS);
    return () => clearTimeout(timer);
  }, [show]);
  if (!show && gone) return null;
  return (
    <div className="contents" data-leaving={!show || undefined} aria-hidden={!show || undefined} inert={!show}>
      {show ? children : last.current}
    </div>
  );
}
