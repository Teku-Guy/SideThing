import { describe, expect, it } from "vitest";
import { drawMascot, MASCOT_STATES } from "./engine";
import { cellOf, clipOf, CLIPS, FACE_FRAMES, FACES, FACE_SOURCES, facesSvg, IDLE_FACES, isBig, MAX_FRAMES, moveAt, nextSteps, padOf, pixelsOf, playlist, poseAt, poseCss, stripSvg, type Clip, type Step, type Track } from "./flipbook";
import { MASCOTS } from "./registry";

const near = { x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1 };

describe("moveAt", () => {
  const track: Track = { part: ".a", ease: "even", keys: [[0, {}], [4, { x: 8, sy: 0.5 }]] };

  it("blends between keys and comes back round to the first", () => {
    expect(moveAt(track, 0, 8)).toEqual(near);
    expect(moveAt(track, 2, 8)).toEqual({ ...near, x: 4, sy: 0.75 });
    expect(moveAt(track, 4, 8)).toEqual({ ...near, x: 8, sy: 0.5 });
    expect(moveAt(track, 6, 8)).toEqual({ ...near, x: 4, sy: 0.75 });
    expect(moveAt(track, 8, 8)).toEqual(moveAt(track, 0, 8));
  });

  it("repeats a shorter track and starts a late one late", () => {
    const quick: Track = { ...track, every: 8, late: 3 };
    expect(moveAt(quick, 3, 24)).toEqual(near);
    expect(moveAt(quick, 7, 24).x).toBe(8);
    expect(moveAt(quick, 15, 24).x).toBe(8);
    // Before it has started it is still at the end of the round before.
    expect(moveAt(quick, 1, 24).x).toBe(4);
  });

  it("works when the first key is not at frame 0", () => {
    expect(moveAt({ ...track, keys: [[2, { x: 2 }], [6, { x: 6 }]] }, 0, 8).x).toBe(4);
  });
});

describe("the clips", () => {
  it.each(MASCOT_STATES)("%s stays within its frames and loops cleanly", (state) => {
    const { frames, fps, tracks, loop, stands } = CLIPS[state];
    expect(frames).toBeLessThanOrEqual(MAX_FRAMES);
    expect(fps).toBeGreaterThan(0);
    // Every pose outside the loop stands for a frame in it.
    expect(stands?.length ?? 0).toBe(frames - (loop ?? frames));
    for (const at of stands ?? []) expect(at).toBeLessThan(loop ?? 0);
    for (const { part, all, every = all ? frames : (loop ?? frames), late = 0, keys } of tracks) {
      expect((all ? frames : (loop ?? frames)) % every, `${part} repeats a whole number of times`).toBe(0);
      expect(late, part).toBeLessThan(every);
      const at = keys.map(([frame]) => frame);
      expect(at, part).toEqual([...new Set(at)].sort((a, b) => a - b));
      expect(Math.max(...at), part).toBeLessThan(every);
    }
  });

  it("starts idle at rest, so the flipbook takes over from the drawing without a jump", () => {
    // Smoke that rises from nothing is the one thing with no place to rest at.
    for (const track of CLIPS.idle.tracks.filter(({ part }) => !part.startsWith(".puff"))) expect({ part: track.part, ...poseAt(CLIPS.idle, track, 0) }).toEqual({ part: track.part, ...near });
  });

  it("names only parts some mascot has in that state", () => {
    for (const state of MASCOT_STATES) {
      const all = Object.entries(MASCOTS).map(([id, spec]) => drawMascot(spec, id, state, 76, "s")).join("");
      // The glow is drawn by useFlipbook.ts, round the lava.
      const names = new Set(["glow", ...[...all.matchAll(/class="([^"]*)"/g)].flatMap(([, list]) => (list ?? "").split(/\s+/))]);
      for (const { part } of CLIPS[state].tracks) {
        for (const [, name] of part.matchAll(/\.([\w-]+)/g)) expect(names.has(name ?? ""), `${state}: ${part}`).toBe(true);
      }
    }
  });
});

/** A small seeded random (mulberry32), so a failure repeats. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("playlist", () => {
  const MINUTES = 60;
  const play = (state: "idle" | "nap", seed: number) => nextSteps(playlist(state, seeded(seed))!, MINUTES * 60_000);
  const eyes = CLIPS.idle.tracks.find((track) => track.part === ".eyes")!;
  const isGlance = ({ frame }: Step) => Math.abs(poseAt(CLIPS.idle, eyes, frame).x) > 0;
  const isShut = ({ frame }: Step) => poseAt(CLIPS.idle, eyes, frame).sy < 0.2;

  it.each(["idle", "nap"] as const)("%s shows only frames there are, each for a while", (state) => {
    for (const { frame, ms } of play(state, 1)) {
      expect(Number.isInteger(frame) && frame >= 0 && frame < CLIPS[state].frames).toBe(true);
      expect(ms).toBeGreaterThanOrEqual(40);
    }
  });

  it("uses every idle frame it costs memory for", () => {
    expect(new Set(play("idle", 2).map(({ frame }) => frame)).size).toBe(CLIPS.idle.frames);
  });

  it.each([1, 2, 3])("blinks 8 to 20 times a minute over an hour (seed %i)", (seed) => {
    const steps = play("idle", seed);
    const blinks = steps.filter((step, i) => isShut(step) && !(steps[i - 1] && isShut(steps[i - 1]!))).length;
    expect(blinks / MINUTES).toBeGreaterThan(8);
    expect(blinks / MINUTES).toBeLessThan(20);
  });

  it("rests 3 to 7 seconds between one thing and the next, and holds a look for 1 to 2", () => {
    const steps = play("idle", 4);
    const loop = CLIPS.idle.loop!;
    const rests: number[] = [], looks: number[] = [];
    let last: "rest" | "look" | "blink" | undefined;
    for (const step of steps) {
      const now = isGlance(step) ? "look" : step.frame < loop ? "rest" : "blink";
      const list = now === "rest" ? rests : now === "look" ? looks : undefined;
      if (list && now === last) list[list.length - 1]! += step.ms;
      else list?.push(step.ms);
      last = now;
    }
    // The short moment between the two halves of a double blink is not a rest.
    const long = rests.slice(0, -1).filter((ms) => ms !== 130);
    expect(Math.min(...long)).toBeGreaterThanOrEqual(3000);
    expect(Math.max(...long)).toBeLessThanOrEqual(7000);
    expect(Math.min(...looks)).toBeGreaterThanOrEqual(1000);
    expect(Math.max(...looks)).toBeLessThanOrEqual(2500);
    // Two looks were never run together: there is a long rest for every look.
    expect(looks.length).toBeGreaterThan(200);
    expect(long.length).toBeGreaterThanOrEqual(looks.length);
    // And no fixed beat: the rests are all different.
    expect(new Set(long.map(Math.round)).size).toBeGreaterThan(long.length / 2);
  });

  it.each(["left", "right"] as const)("keeps its eyes to the %s while there is something to watch, and blinks", (side) => {
    const steps = nextSteps(playlist("idle", seeded(5), side)!, 60_000);
    expect(steps.every((step) => isGlance(step) && Math.sign(poseAt(CLIPS.idle, eyes, step.frame).x) === (side === "left" ? -1 : 1))).toBe(true);
    expect(steps.filter(isShut).length).toBeGreaterThan(8);
  });

  it("leaves the other clips to go round and round", () => {
    expect(playlist("music", Math.random)).toBeNull();
    expect(playlist("music", Math.random, "left")).toBeNull();
  });
});

describe("clipOf", () => {
  it("worries without the red, in as many frames", () => {
    const worried = clipOf("hot", "worried");
    expect(worried.frames).toBe(CLIPS.hot.frames);
    expect(worried.tracks.some(({ part }) => part.includes("heat"))).toBe(false);
    expect(clipOf("nap", "worried")).toBe(CLIPS.nap);
  });
});

describe("the variants", () => {
  it.each([["hot", "warm"], ["hot", "tired"], ["music", "calm"]] as const)("%s, %s is a clip of its own that loops cleanly", (state, variant) => {
    const { frames, fps, tracks } = clipOf(state, variant);
    expect(clipOf(state, variant)).not.toBe(CLIPS[state]);
    expect(frames).toBeLessThanOrEqual(MAX_FRAMES);
    expect(fps).toBeLessThanOrEqual(CLIPS[state].fps);
    for (const { part, every = frames, late = 0, keys } of tracks) {
      expect(frames % every, part).toBe(0);
      expect(late, part).toBeLessThan(every);
      expect(Math.max(...keys.map(([frame]) => frame)), part).toBeLessThan(every);
    }
  });

  it("sways less beside a running block", () => {
    const most = (variant?: "calm") => Math.max(...clipOf("music", variant).tracks.filter(({ part }) => part === ".body").flatMap(({ keys }) => keys.map(([, move]) => Math.abs(move.y ?? 0))));
    expect(most("calm")).toBeLessThan(most() / 2);
  });
});

describe("a big mascot", () => {
  it("is one over 100 px, with down to half the pixels each way", () => {
    expect([76, 100, 150, 230].map(isBig)).toEqual([false, false, true, true]);
    expect(pixelsOf(76)).toBe(cellOf(76));
    expect([150, 210, 230].map(pixelsOf)).toEqual([132, 132, 144]);
    const svg = stripSvg({ className: "cn", body: "<g/>", defs: "", css: "" }, clipOf("music", undefined, 230), 230);
    expect(svg).toContain(`width="${16 * 144}" height="144" viewBox="0 0 ${16 * 288} 288"`);
  });

  it("keeps the beat of music in fewer frames, and the blink in it", () => {
    for (const variant of [undefined, "calm"] as const) {
      const whole = clipOf("music", variant), big = clipOf("music", variant, 230);
      expect(big.frames).toBe(16);
      expect(big.frames / big.fps).toBeCloseTo(whole.frames / whole.fps);
      const eyes = big.tracks.find(({ part }) => part === ".eyes")!;
      expect(Math.min(...Array.from({ length: 16 }, (_, frame) => poseAt(big, eyes, frame).sy))).toBeCloseTo(0.1);
      // Both ends of the sway are still there.
      const body = big.tracks.find(({ part }) => part === ".body")!, wide = whole.tracks.find(({ part }) => part === ".body")!;
      expect([0, 4].map((frame) => poseAt(big, body, frame).r)).toEqual([0, 6].map((frame) => poseAt(whole, wide, frame).r));
    }
  });

  it("cheers in 16 frames at 14 a second, and has the other clips whole", () => {
    expect(clipOf("cheer", undefined, 210)).toMatchObject({ frames: 16 });
    expect(clipOf("cheer", undefined, 210).fps).toBeCloseTo(14);
    for (const state of ["idle", "nap", "typing", "hot"] as const) expect(clipOf(state, undefined, 230)).toBe(CLIPS[state]);
  });

  it("shuts its eyes for a face, in poses of the idle clip", () => {
    const eyes = CLIPS.idle.tracks.find(({ part }) => part === ".eyes")!;
    for (const { on } of Object.values(IDLE_FACES)) expect(poseAt(CLIPS.idle, eyes, on).sy).toBeLessThan(0.2);
  });
});

describe("the faces", () => {
  it("are at most eight held frames, each used, in one strip", () => {
    expect(FACE_FRAMES).toBeLessThanOrEqual(8);
    const used = Object.values(FACES).flatMap(({ on, through }) => (through === undefined ? [on] : [through, on]));
    expect([...used].sort()).toEqual(Array.from({ length: FACE_FRAMES }, (_, i) => i));
    const drawings = Object.fromEntries(Object.keys(FACE_SOURCES).map((name) => [name, { className: `cn ${name}`, body: `<g class="body" id="${name}"/>`, defs: "", css: "" }])) as Parameters<typeof facesSvg>[0];
    const svg = facesSvg(drawings, 76);
    expect(svg).toContain(`width="${cellOf(76) * FACE_FRAMES}"`);
    expect(svg).not.toMatch(/undefined|NaN/);
  });
});

describe("poseCss", () => {
  const clip: Clip = { frames: 4, fps: 4, tracks: [{ part: ".eyes", origin: "50% 50%", ease: "even", keys: [[0, {}], [1, { sy: 0.1 }], [2, {}], [3, { sy: 0.1 }]] }] };

  it("writes nothing for a part at rest, and one rule for frames posed alike", () => {
    expect(poseCss(clip)).toBe(".f1 .eyes,.f3 .eyes{transform:scale(1,0.1);transform-origin:50% 50%}");
  });

  it("always writes the opacity of a part that fades", () => {
    const css = poseCss({ ...clip, tracks: [{ part: ".z", ease: "even", keys: [[0, { o: 0 }], [2, { o: 1 }]] }] });
    expect(css).toContain(".f0 .z{opacity:0}");
    expect(css).toContain(".f2 .z{opacity:1}");
  });
});

describe("stripSvg", () => {
  it("lays the frames side by side with the shared parts once", () => {
    const svg = stripSvg({ className: "cn cn-idle", body: '<g class="body"/>', defs: '<linearGradient id="s"/>', css: ".s0{fill:red}" }, CLIPS.idle, 76);
    const cell = cellOf(76);
    expect(cell).toBe(76 + 2 * padOf(76));
    expect(svg).toContain(`width="${cell * 24}" height="${cell}"`);
    expect(svg.match(/<g class="body"\/>/g)).toHaveLength(24);
    expect(svg.match(/id="s"/g)).toHaveLength(1);
    expect(svg).toContain(`<svg class="f23" x="${cell * 23}"`);
    expect(svg).not.toContain("var(");
  });
});
