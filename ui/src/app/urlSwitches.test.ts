import { expect, it } from "vitest";
import { readSwitches } from "./urlSwitches";

it("asks for nothing without switches", () => {
  expect(readSwitches("?look=mono")).toEqual({
    moment: null,
    gallery: false,
    frozen: false,
    settingsOpen: false,
    idleMs: undefined,
    drowsyMs: undefined,
    focus: { index: null, scrubbing: false },
  });
});

it("reads every switch", () => {
  expect(readSwitches("?moment=vol&gallery=mascots&freeze=1&settings=1&idle=3&drowsy=0.5&focus=0&scrub=1")).toEqual({
    moment: "vol",
    gallery: true,
    frozen: true,
    settingsOpen: true,
    idleMs: 3000,
    drowsyMs: 500,
    focus: { index: 0, scrubbing: true },
  });
});

it.each(["0", "-2", "soon", "", "Infinity"])("takes no wait from %j", (value) => {
  const { idleMs, drowsyMs } = readSwitches(`?idle=${value}&drowsy=${value}`);
  expect([idleMs, drowsyMs]).toEqual([undefined, undefined]);
});
