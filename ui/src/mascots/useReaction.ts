import { useEffect, useRef, useState } from "react";
import { reactionFor, type Cue } from "./reactions";

type Seen = Parameters<typeof reactionFor>[0];

/** The last reaction the data called for, to hand to `CornerBuddy` and `BuddyHome` as `react`. */
export function useReaction(data: Seen): Cue | undefined {
  const [cue, setCue] = useState<Cue>();
  const before = useRef(data);
  useEffect(() => {
    const reaction = reactionFor(before.current, data);
    before.current = data;
    if (reaction) setCue((last) => ({ reaction, count: (last?.count ?? 0) + 1 }));
  }, [data]);
  return cue;
}
