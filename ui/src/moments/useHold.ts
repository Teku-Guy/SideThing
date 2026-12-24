import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { HOLD_CONFIRM_MS, HOLD_SHOWN_AFTER_MS, holdConfirmed, holdContinues, holdProgress, type HeldBy, type Hold, type HoldSign } from "./hold";

/** The pointer that is down now, and the button it went down on. */
interface Down {
  held: Extract<HeldBy, { by: "pointer" }>;
  button: Element | null;
  /** Where the button was then. */
  box: DOMRect | null;
}

/**
 * Runs a hold. `startByPointer(id)` is called from the tile's own pointerdown, `startByDial(id)`
 * when the dial goes down on it, and `end()` when either is let go. If the hold lasts,
 * `onConfirm(id)` is called once. Whether it may last is `holdContinues` in hold.ts: this hook
 * listens to the whole window and tells it everything that happens, so a hold does not depend on
 * its tile still being there to hear the finger come up.
 *
 * `frontFor(id)` names what is in front while the tile can be held, and is null when it cannot be
 * (another screen, something over it, no such tile). The hold ends as soon as the answer changes.
 *
 * `holding` is the tile to show the overlay for, which waits a moment; `progress` is 0 to 1.
 */
export function useHold(
  onConfirm: (id: string) => void,
  frontFor: (id: string) => string | null,
): {
  holding: string | null;
  progress: number;
  startByPointer(id: string): void;
  startByDial(id: string): void;
  end(): void;
} {
  const [hold, setHold] = useState<Hold | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  // The hold as it stands right now, not as it was at the last draw: once it is null here nothing
  // can confirm it, however late the screen redraws.
  const running = useRef<{ hold: Hold; button: Element | null; box: DOMRect | null } | null>(null);
  const down = useRef<Down | null>(null);
  const latest = useRef({ onConfirm, frontFor });
  latest.current = { onConfirm, frontFor };

  const stop = useCallback(() => {
    if (!running.current) return;
    running.current = null;
    setHold(null);
    setProgress(null);
  }, []);
  /** Tells the running hold what happened, and ends it if it may not go on. */
  const tell = useCallback(
    (sign: HoldSign) => {
      if (running.current && !holdContinues(running.current.hold, sign)) stop();
    },
    [stop],
  );
  const look = useCallback(() => {
    const now = running.current;
    if (!now) return;
    tell({
      type: "look",
      front: latest.current.frontFor(now.hold.id),
      tileThere: now.hold.held.by === "dial" || now.button?.isConnected === true,
      hidden: document.hidden,
    });
  }, [tell]);

  // Always listening, and capturing: attached only once a hold runs, they could miss a finger that
  // comes up before the next draw.
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      const button = event.target instanceof Element ? event.target.closest("button") : null;
      const stage = document.querySelector("[data-stage]");
      const scale = stage ? stage.getBoundingClientRect().width / 800 : 1;
      // Only a finger or the main mouse button can hold.
      down.current =
        event.button === 0
          ? { held: { by: "pointer", pointerId: event.pointerId, x: event.clientX, y: event.clientY, scale }, button, box: button?.getBoundingClientRect() ?? null }
          : null;
    };
    const onEnd = (event: PointerEvent) => {
      if (down.current?.held.pointerId === event.pointerId) down.current = null;
      tell({ type: event.type === "pointerup" ? "pointerUp" : "pointerCancel", pointerId: event.pointerId });
    };
    const onMove = (event: PointerEvent) => {
      const box = running.current?.box;
      if (!box) return;
      const { clientX: x, clientY: y } = event;
      // A touch is tied to the button it began on, so the page never says it left: look.
      const onTile = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      tell({ type: "pointerMove", pointerId: event.pointerId, x, y, pressed: (event.buttons & 1) === 1, onTile });
    };
    const onKeyDown = (event: KeyboardEvent) => tell({ type: "keyDown", key: event.key, repeat: event.repeat });
    const onKeyUp = (event: KeyboardEvent) => tell({ type: "keyUp", key: event.key });
    const onBlur = () => {
      down.current = null;
      tell({ type: "blur" });
    };
    const capture = { capture: true };
    addEventListener("pointerdown", onDown, capture);
    addEventListener("pointerup", onEnd, capture);
    addEventListener("pointercancel", onEnd, capture);
    addEventListener("pointermove", onMove, capture);
    addEventListener("keydown", onKeyDown, capture);
    addEventListener("keyup", onKeyUp, capture);
    // Not capturing: that would also hear every button in the page losing focus.
    addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", look);
    return () => {
      removeEventListener("pointerdown", onDown, capture);
      removeEventListener("pointerup", onEnd, capture);
      removeEventListener("pointercancel", onEnd, capture);
      removeEventListener("pointermove", onMove, capture);
      removeEventListener("keydown", onKeyDown, capture);
      removeEventListener("keyup", onKeyUp, capture);
      removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", look);
      running.current = null;
    };
  }, [tell, look]);

  // After every draw: the draw may have put something else in front. On purpose without a list.
  useLayoutEffect(look);

  useEffect(() => {
    if (!hold) return;
    let due = false;
    // Thirty redraws a second is smooth enough for a ring, and gentle on the Car Thing.
    const timer = setInterval(() => {
      look();
      if (running.current?.hold !== hold) return;
      const now = Date.now();
      if (now - hold.since >= HOLD_SHOWN_AFTER_MS) setProgress(holdProgress(hold, now));
      if (!holdConfirmed(hold, now)) return;
      // Confirmed one tick after the time is up. If the page was stuck when it ran out, a finger
      // that came up meanwhile is still waiting to be heard, and it is heard before the next tick.
      if (!due) {
        due = true;
        return;
      }
      stop();
      latest.current.onConfirm(hold.id);
    }, 33);
    return () => clearInterval(timer);
  }, [hold, look, stop]);

  const start = useCallback(
    (id: string, held: HeldBy, on: Pick<Down, "button" | "box">) => {
      stop();
      const front = latest.current.frontFor(id);
      if (front === null || document.hidden) return;
      const next: Hold = { id, since: Date.now(), front, held };
      running.current = { hold: next, button: on.button, box: on.box };
      setHold(next);
    },
    [stop],
  );
  const startByPointer = useCallback(
    (id: string) => {
      // Without a finger that is known to be down there is nothing to hear come up: no hold.
      if (down.current?.button) start(id, down.current.held, down.current);
    },
    [start],
  );
  const startByDial = useCallback((id: string) => start(id, { by: "dial" }, { button: null, box: null }), [start]);
  const end = useCallback(() => tell({ type: "letGo" }), [tell]);

  return { holding: hold && progress !== null ? hold.id : null, progress: progress ?? 0, startByPointer, startByDial, end };
}

export { HOLD_CONFIRM_MS };
