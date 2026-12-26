import { describe, expect, it } from "vitest";
import { coverTint } from "./tint";

const pixels = (...colours: [number, number, number, number?][]) => colours.flatMap(([r, g, b, a = 255]) => [r, g, b, a]);
const times = <T,>(count: number, one: T): T[] => Array.from({ length: count }, () => one);

describe("coverTint", () => {
  it("takes the vivid colour of a cover, not the black or white around it", () => {
    const rose = coverTint(pixels(...times(90, [0, 0, 0] as [number, number, number]), ...times(10, [220, 20, 30] as [number, number, number])))!;
    const [r, g, b] = rose.split(" ").map(Number);
    expect(r).toBe(200);
    expect(g!).toBeLessThan(60);
    expect(b!).toBeLessThan(60);
    const framed = coverTint(pixels(...times(80, [255, 255, 255] as [number, number, number]), ...times(20, [0, 160, 70] as [number, number, number])))!;
    const [fr, fg] = framed.split(" ").map(Number);
    expect(fg).toBe(200);
    expect(fr!).toBeLessThan(120);
  });

  it("brings a dark or a bright cover to the same middling brightness", () => {
    expect(coverTint(pixels([20, 60, 10]))).toBe("67 200 33");
    expect(coverTint(pixels([255, 128, 0]))).toBe("200 100 0");
  });

  it("gives a grey for a cover with no colour, and nothing for no picture", () => {
    expect(coverTint(pixels([90, 90, 90], [30, 30, 30]))).toBe("200 200 200");
    expect(coverTint(pixels([0, 0, 0]))).toBe("120 120 120");
    expect(coverTint([])).toBeNull();
    expect(coverTint(pixels([255, 0, 0, 0]))).toBeNull();
  });
});
