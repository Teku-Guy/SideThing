/**
 * How wide each bar of a row of blocks is, in px: its share of `room` by its minutes, but at least
 * `min`, so that its name under it is never cut. What the short ones are given comes off the
 * others, so the row stays as true to the minutes as it can. A length that is not known is 0, and
 * gets the least; with none known the bars are all alike. `room` must hold them all at `min`.
 */
export function barWidths(minutes: number[], room: number, min: number): number[] {
  const narrow = new Set<number>();
  for (;;) {
    const left = room - narrow.size * min;
    const total = minutes.reduce((sum, each, i) => (narrow.has(i) ? sum : sum + each), 0);
    const widths = minutes.map((each, i) => (narrow.has(i) ? min : total > 0 ? (left * each) / total : left / minutes.length));
    const next = widths.findIndex((width, i) => width < min && !narrow.has(i));
    if (next < 0) return widths;
    narrow.add(next);
  }
}
