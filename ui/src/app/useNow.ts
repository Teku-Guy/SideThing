import { useEffect, useMemo, useRef, useState } from "react";
import { msToNextMinute, wallClock, type WallClock } from "../data/clock";
import type { ClockReading } from "../data/types";

/**
 * What time it is: the one source for every clock, date, greeting and end time on screen. `source`
 * is what the data says the time was when it arrived (`data.clock`). From that moment the time is
 * counted on with `performance.now()`, which only measures and cannot be set, so the device's own
 * clock plays no part. Undefined when the data says no time: then nothing shows one.
 *
 * It gives a new value once a minute, on the minute, and the same object in between. `frozen` keeps
 * it at the source's moment, for a picture.
 */
export function useNow(source: ClockReading | undefined, frozen = false): WallClock | undefined {
  const epochMs = source?.epochMs;
  const utcOffsetMin = source?.utcOffsetMin;
  // When this reading arrived. A new one, with another moment or zone, is counted on from its own arrival.
  const arrived = useRef<{ epochMs: number; utcOffsetMin: number; at: number } | undefined>(undefined);
  if (epochMs === undefined || utcOffsetMin === undefined) arrived.current = undefined;
  else if (arrived.current?.epochMs !== epochMs || arrived.current.utcOffsetMin !== utcOffsetMin) arrived.current = { epochMs, utcOffsetMin, at: performance.now() };
  const since = () => (frozen || !arrived.current ? 0 : performance.now() - arrived.current.at);

  const [, drawAgain] = useState(0);
  useEffect(() => {
    if (frozen || epochMs === undefined || utcOffsetMin === undefined) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      // A little past the minute, so a timer that fires early by a hair still finds the new one.
      timer = setTimeout(() => {
        drawAgain((count) => count + 1);
        wait();
      }, msToNextMinute({ epochMs, utcOffsetMin }, since()) + 20);
    };
    wait();
    return () => clearTimeout(timer);
    // `since` reads a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frozen, epochMs, utcOffsetMin]);

  const now = wallClock(source, since());
  const minute = now ? [now.year, now.month, now.day, now.weekday, now.hours, now.minutes].join() : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => now, [minute]);
}
