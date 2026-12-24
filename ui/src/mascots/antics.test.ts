// @ts-expect-error The app has no Node types: this test runs in Node, the app never does.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ANTICS, canAntic, GAP_MAX_MS, GAP_MIN_MS, nextAntic, nextGapMs } from "./antics";
import { drawMascot, MASCOT_STATES, type MascotState } from "./engine";
import { FAMILIES, type MascotId } from "./families";
import { MASCOTS } from "./registry";

const css: string = readFileSync(new URL("./antics.css", import.meta.url), "utf8");

/** A small seeded random (mulberry32), so a failure repeats. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function draw(times: number, state: MascotState, kind?: MascotId): string[] {
  const random = seeded(7);
  const names: string[] = [];
  for (let i = 0; i < times; i++) names.push(nextAntic(names.at(-1) ?? null, random, state, kind).name);
  return names;
}

describe("nextAntic", () => {
  const namesFor = (state: MascotState) => ANTICS.filter((antic) => antic.state === state).map((antic) => antic.name);

  it.each(["idle", "nap", "music"] as const)("%s: never the same antic twice in a row, and gets round to all of its own", (state) => {
    const names = draw(2000, state);
    expect(names.some((name, i) => name === names[i - 1]) && namesFor(state).length > 1).toBe(false);
    expect(new Set(names)).toEqual(new Set(namesFor(state)));
  });

  it("never mirrors a mascot with writing on it", () => {
    const written = FAMILIES.flat().filter((id) => drawMascot(MASCOTS[id], id, "idle", 76, "s").includes("<text"));
    expect(written).toEqual(["wave", "dial"]);
    for (const id of [...written, "waveB", "dialB"] as MascotId[]) {
      expect(draw(300, "idle", id)).not.toContain("spin");
      // Its one other dance plays every time.
      expect(new Set(draw(50, "music", id))).toEqual(new Set(["big-bounce"]));
    }
    expect(draw(300, "idle", "mochi")).toContain("spin");
  });
});

describe("nextGapMs", () => {
  it("waits between 12 and 30 seconds", () => {
    expect([GAP_MIN_MS, GAP_MAX_MS]).toEqual([12_000, 30_000]);
    expect(nextGapMs(() => 0)).toBe(12_000);
    const random = seeded(3);
    for (let i = 0; i < 1000; i++) {
      const gap = nextGapMs(random);
      expect(gap).toBeGreaterThanOrEqual(12_000);
      expect(gap).toBeLessThanOrEqual(30_000);
    }
  });
});

describe("canAntic", () => {
  it("is for the calm states and music only", () => {
    expect(MASCOT_STATES.filter(canAntic).sort()).toEqual(["idle", "music", "nap"]);
  });
});

describe("antics.css", () => {
  it("has keyframes for every antic and no others", () => {
    const keyframes = [...css.matchAll(/@keyframes cn-antic-([\w-]+)/g)].map((match) => match[1]);
    expect(keyframes.sort()).toEqual(ANTICS.map((antic) => antic.name).sort());
  });

  it("plays each one for as long as antics.ts says", () => {
    const rules = [...css.matchAll(/\[data-antic="([\w-]+)"\][^{]*\{ animation: cn-antic-([\w-]+) ([\d.]+)s [\w-]+ 1 !important; \}/g)];
    const timed = rules.map(([, rule, keyframes, seconds]) => ({ rule, keyframes, ms: Math.round(Number(seconds) * 1000) }));
    expect(timed).toEqual(ANTICS.map(({ name, ms }) => ({ rule: name, keyframes: name, ms })));
  });

  it("moves only transform", () => {
    const bodies = css.split("\n").filter((line) => line.startsWith("@keyframes"));
    const moved = bodies.flatMap((line) => [...line.matchAll(/([\w-]+):/g)].map((match) => match[1]));
    expect(new Set(moved)).toEqual(new Set(["transform"]));
  });
});
