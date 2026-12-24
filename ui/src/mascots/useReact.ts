import { useEffect, useState } from "react";
import { REACTIONS, type Cue, type Reaction } from "./reactions";

/**
 * Plays a cue once, each time another one comes in. The one there as it appears is old news.
 * `touch` counts the touches and `touched` says one is being answered: a touch ends a reaction for
 * good, and a cue that comes in during one waits for it, so the press that woke the buddy does not
 * hide what the press did. `count` is how many there have been.
 */
export function useReact(cue: Cue | undefined, touch: number, touched: boolean): { name: Reaction | undefined; count: number } {
  const [seen, setSeen] = useState(cue);
  const [count, setCount] = useState(0);
  const [playing, setPlaying] = useState<{ reaction: Reaction; touch: number }>();
  if (cue !== seen) {
    setSeen(cue);
    if (cue && cue.count !== seen?.count) {
      setPlaying({ reaction: cue.reaction, touch });
      setCount(count + 1);
    }
  }
  const on = playing !== undefined && playing.touch === touch && !touched;
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setPlaying(undefined), REACTIONS[playing.reaction]);
    return () => clearTimeout(timer);
  }, [on, playing]);
  return { name: on ? playing.reaction : undefined, count };
}
