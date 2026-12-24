import { useEffect, useRef, useState } from "react";

/** How many of the latest events are listed. */
const SHOWN = 5;

interface Heard {
  id: number;
  text: string;
}

/** `?keys=1` turns the readout on. */
const wanted = () => new URLSearchParams(location.search).get("keys") === "1";

/**
 * A small readout, in the top left corner, of what the controls really send: the last five key and
 * wheel events, newest first. It is there to press each control of the device once and read off its
 * code, because the list in input.ts is a guess. It only listens, so everything still works as usual.
 * Without `?keys=1` it draws nothing and hears nothing.
 */
export function KeyProbe() {
  const [on] = useState(wanted);
  const [heard, setHeard] = useState<Heard[]>([]);
  const count = useRef(0);

  useEffect(() => {
    if (!on) return;
    const add = (text: string) => {
      const id = ++count.current;
      setHeard((before) => [{ id, text }, ...before].slice(0, SHOWN));
    };
    const downAt = new Map<string, number>();
    // `code` is empty for some hardware keys, and then only the old number tells them apart.
    const nameOf = (event: KeyboardEvent) => `key "${event.key}" code ${event.code || "none"} (${event.keyCode})`;
    const idOf = (event: KeyboardEvent) => event.code || `${event.key} ${event.keyCode}`;
    const onDown = (event: KeyboardEvent) => {
      // A held key that repeats would push everything else off the list.
      if (event.repeat) return;
      downAt.set(idOf(event), event.timeStamp);
      add(`down ${nameOf(event)}`);
    };
    const onUp = (event: KeyboardEvent) => {
      const since = downAt.get(idOf(event));
      downAt.delete(idOf(event));
      add(`up ${nameOf(event)} ${since === undefined ? "no down heard" : `held ${Math.round(event.timeStamp - since)} ms`}`);
    };
    const onWheel = (event: WheelEvent) =>
      add(`wheel deltaX ${Math.round(event.deltaX)} deltaY ${Math.round(event.deltaY)} mode ${event.deltaMode}`);
    // Capturing, so nothing on the page can keep an event from being listed.
    addEventListener("keydown", onDown, true);
    addEventListener("keyup", onUp, true);
    addEventListener("wheel", onWheel, { capture: true, passive: true });
    return () => {
      removeEventListener("keydown", onDown, true);
      removeEventListener("keyup", onUp, true);
      removeEventListener("wheel", onWheel, true);
    };
  }, [on]);

  if (!on) return null;
  return (
    <div data-key-probe className="pointer-events-none absolute top-2 left-2 z-[60] rounded-[6px] bg-bk p-2 text-[14px] leading-[20px] font-medium text-fg tabular-nums">
      {heard.length === 0 ? "Press or turn a control" : heard.map(({ id, text }) => <div key={id}>{text}</div>)}
    </div>
  );
}
