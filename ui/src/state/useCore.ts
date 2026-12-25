import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SampleData } from "../data/types";
import { saveLengths } from "../settings";
import { called, closed, frameText, helloPayload, isWaiting, pairAnswer, pairPrompt, retryAfter, shownData, stampOf, UNLINKED, type Call, type Linked, type PairPrompt } from "./core";
import { receive } from "./fromProtocol";
import { readFrame } from "./protocol";
import type { DataActions } from "./useStandIn";

/** While a tile waits for its answer the page looks again this often, so the answer is not late. */
const WAITING_TICK_MS = 200;
const TICK_MS = 1000;

export interface FromCore {
  data: SampleData;
  actions: DataActions;
  /** Nothing can be undone on this link: no message puts a skip back. */
  undo: null;
  /** The pairing prompt that is up, if any. */
  pairing: PairPrompt | null;
  /** Answers the prompt that is up. A press on one that is gone does nothing. */
  answerPair(accepted: boolean): void;
}

/**
 * The data and the actions on a link to the device core at `address` (`ws://<host>/ws`), in the shape
 * the stand-in gives them. With no address it does nothing at all. The page says hello, keeps what
 * the frames say (`fromProtocol.ts`), and sends what a call becomes (`toProtocol.ts`). When the link
 * closes it tries again by itself, after 1 second, then 2, up to 10.
 *
 * Every age is measured with `performance.now()`, which cannot be set: the core may set the device's
 * own clock at any moment.
 */
export function useCore(address: string | null): FromCore {
  const [linked, setLinked] = useState<Linked>(UNLINKED);
  const linkedNow = useRef(linked);
  const [now, setNow] = useState(() => performance.now());
  const socket = useRef<WebSocket | null>(null);
  const sent = useRef(0);

  const keep = useCallback((next: Linked) => {
    if (next === linkedNow.current) return;
    linkedNow.current = next;
    setLinked(next);
    setNow(performance.now());
  }, []);

  useEffect(() => {
    if (address === null) return;
    let gone = false;
    let failed = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      const ws = new WebSocket(address);
      socket.current = ws;
      ws.onopen = () => {
        failed = 0;
        ws.send(frameText("hello", helloPayload(), `ui-${++sent.current}`, stampOf(linkedNow.current.session, performance.now(), Date.now())));
      };
      ws.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        const read = readFrame(event.data);
        if (!read.ok) console.warn(`core: frame dropped (${read.why})`);
        else if ("frame" in read) keep({ ...linkedNow.current, session: receive(linkedNow.current.session, read.frame, performance.now()) });
      };
      ws.onclose = () => {
        if (socket.current === ws) socket.current = null;
        if (gone) return;
        keep(closed(linkedNow.current));
        timer = setTimeout(open, retryAfter(failed++));
      };
    };
    open();
    return () => {
      gone = true;
      clearTimeout(timer);
      socket.current?.close();
      socket.current = null;
    };
  }, [address, keep]);

  const waiting = address !== null && isWaiting(linked.session, now);
  useEffect(() => {
    if (address === null) return;
    const timer = setInterval(() => setNow(performance.now()), waiting ? WAITING_TICK_MS : TICK_MS);
    return () => clearInterval(timer);
  }, [address, waiting]);

  const data = useMemo(() => shownData(linked, now), [linked, now]);
  const dataNow = useRef(data);
  dataNow.current = data;

  const send = useCallback((text: (id: string, ts: number) => string) => {
    const ws = socket.current;
    if (ws?.readyState !== WebSocket.OPEN) return;
    ws.send(text(`ui-${++sent.current}`, stampOf(linkedNow.current.session, performance.now(), Date.now())));
  }, []);

  const call = useCallback(
    (one: Call) => {
      const at = performance.now();
      const result = called(linkedNow.current, one, shownData(linkedNow.current, at), at);
      if (result.why) console.debug(`core: ${one.name} sends nothing (${result.why})`);
      const { lengths } = result.linked.local;
      if (lengths && lengths !== linkedNow.current.local.lengths) saveLengths(lengths);
      keep(result.linked);
      for (const message of result.send) send((id, ts) => frameText(message.type, message.payload, id, ts));
    },
    [keep, send],
  );

  const actions = useMemo<DataActions>(
    () => ({
      togglePlay: () => call({ name: "togglePlay", args: [] }),
      seekBy: (seconds) => call({ name: "seekBy", args: [seconds] }),
      nextTrack: () => call({ name: "nextTrack", args: [] }),
      previousTrack: () => call({ name: "previousTrack", args: [] }),
      volumeBy: (share) => call({ name: "volumeBy", args: [share] }),
      startSession: () => call({ name: "startSession", args: [] }),
      togglePomodoro: () => call({ name: "togglePomodoro", args: [] }),
      skipPhase: () => call({ name: "skipPhase", args: [] }),
      askStop: () => call({ name: "askStop", args: [] }),
      confirmStop: () => call({ name: "confirmStop", args: [] }),
      cancelStop: () => call({ name: "cancelStop", args: [] }),
      dismissTurn: () => call({ name: "dismissTurn", args: [] }),
      dismissSummary: () => call({ name: "dismissSummary", args: [] }),
      adjustLength: (which, deltaMin) => call({ name: "adjustLength", args: [which, deltaMin] }),
      usePreset: (id) => call({ name: "usePreset", args: [id] }),
      undoTimer: () => {},
      runTile: (id) => call({ name: "runTile", args: [id] }),
      runHeldTile: (id) => call({ name: "runHeldTile", args: [id] }),
      showDeckPage: (index) => call({ name: "showDeckPage", args: [index] }),
    }),
    [call],
  );

  const pairing = useMemo(() => pairPrompt(linked.session), [linked.session]);
  const answerPair = useCallback(
    (accepted: boolean) => {
      const up = pairPrompt(linkedNow.current.session);
      const answer = up && pairAnswer(linkedNow.current.session, up, accepted);
      if (answer) send((id, ts) => frameText("agent.pair", answer, id, ts));
    },
    [send],
  );

  return { data, actions, undo: null, pairing, answerPair };
}
