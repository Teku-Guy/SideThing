import { useState } from "react";
import type { MascotState } from "./engine";

/** Lines that differ only in a number are one line that counts: "Volume 64", "Volume 65". */
const kindOf = (line: string) => line.replace(/\d+/g, "#");

/**
 * The line to show, or null. One that a newer line took the place of does not come back when that
 * one clears, and a change of mood ends the line that was up: it was about something else. A line
 * about the change itself comes after it, so it is not touched. With no line everything starts over.
 */
export function useLine(says: string | null | undefined, mood: MascotState): string | null {
  const line = says || null;
  const [seen, setSeen] = useState({ line, mood, over: [] as string[] });
  let { over } = seen;
  if (seen.line !== line || seen.mood !== mood) {
    if (line === null) over = [];
    else if (seen.line === line) over = [...over, kindOf(line)];
    else if (seen.line && kindOf(seen.line) !== kindOf(line)) over = [...over, kindOf(seen.line)];
    setSeen({ line, mood, over });
  }
  return line !== null && over.includes(kindOf(line)) ? null : line;
}
