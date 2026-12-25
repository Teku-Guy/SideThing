import type { SampleData } from "../data/types";
import type { PairPrompt } from "./core";
import type { Undo } from "./standin";
import type { ClockSwitch } from "./standinClock";
import { useCore } from "./useCore";
import { useStandIn, type DataActions } from "./useStandIn";

export interface Source {
  data: SampleData;
  actions: DataActions;
  undo: Undo["what"] | null;
  /** The pairing prompt that is up. Only a core ever has one. */
  pairing: PairPrompt | null;
  answerPair(accepted: boolean): void;
}

const NO_ANSWER = () => {};

/**
 * Where the screens get their data: the device core at `core` (`ws://<host>/ws`) when the address
 * names one with `?core=`, or else the stand-in. The one that is not used stands still.
 */
export function useData(frozen: boolean, clock: ClockSwitch, core: string | null): Source {
  const standIn = useStandIn(frozen || core !== null, clock);
  const fromCore = useCore(core);
  return core === null ? { ...standIn, pairing: null, answerPair: NO_ANSWER } : fromCore;
}
