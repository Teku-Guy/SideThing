import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { bubbleSpot, LINE_MAX, TWO_LINES_MAX, type Rect } from "./spot";

/** The parts of a screen that has just come up have risen into place by now. */
const SETTLE_MS = 500;

const ONE = "text-[15px]";
const TWO = "text-[14px] leading-[1.25]";
const BOX = "absolute w-max rounded-look bg-fg px-3 py-1.5 font-bold text-bk";

/** The words, cut short inside the bubble's padding, where a third line would still show. */
const Words = ({ lines, children }: { lines: 1 | 2; children: string }) => <span className={lines === 1 ? "block truncate" : "line-clamp-2 text-balance"}>{children}</span>;

/**
 * What the small buddy says, in a bubble where it covers nothing that can be pressed
 * (`bubbleSpot`): on one line if that fits, or else on two, and not at all where neither does. It
 * is measured, out of sight, before it is first shown, and once more when a new screen has come to
 * rest. `around` gives what is on the stage now and is asked only then. `at` is the buddy's top left corner.
 */
export function SpeechBubble({ text, at, size, stage, around, under }: { text: string; at: { x: number; y: number }; size: number; stage: { width: number; height: number }; around: () => { controls: Rect[]; words: Rect[] }; under?: string }) {
  const one = useRef<HTMLDivElement>(null);
  const two = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<{ asked: string; spot: ReturnType<typeof bubbleSpot> }>();
  const where = [text, at.x, at.y, under].join("|");
  const [settled, setSettled] = useState<string>();
  useEffect(() => {
    const timer = setTimeout(() => setSettled(where), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [where]);
  const asked = `${where}|${settled === where}`;
  const ask = useRef(around);
  ask.current = around;
  useLayoutEffect(() => {
    if (!one.current || !two.current) return;
    const sizeOf = ({ offsetWidth, offsetHeight }: HTMLElement) => ({ width: offsetWidth, height: offsetHeight });
    const words = one.current.firstElementChild!;
    const whole = words.scrollWidth <= words.clientWidth;
    const spot = bubbleSpot({ buddy: at, size, stage, sizes: { one: sizeOf(one.current), two: sizeOf(two.current) }, whole, ...ask.current() });
    setPlaced({ asked, spot });
    // Everything it depends on is in `asked`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  if (placed?.asked !== asked) {
    return (
      <>
        <div ref={one} aria-hidden className={`invisible ${BOX} ${ONE}`} style={{ maxWidth: LINE_MAX }}>
          <Words lines={1}>{text}</Words>
        </div>
        <div ref={two} aria-hidden className={`invisible ${BOX} ${TWO}`} style={{ maxWidth: TWO_LINES_MAX }}>
          <Words lines={2}>{text}</Words>
        </div>
      </>
    );
  }
  const { spot } = placed;
  if (!spot) return null;
  return (
    <div role="status" className={`${BOX} ${spot.lines === 1 ? ONE : TWO}`} style={{ left: spot.x - at.x, top: spot.y - at.y, maxWidth: spot.lines === 1 ? LINE_MAX : TWO_LINES_MAX }}>
      <Words lines={spot.lines}>{text}</Words>
    </div>
  );
}
