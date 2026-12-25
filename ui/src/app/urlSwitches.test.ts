import { describe, expect, it } from "vitest";
import { SAMPLE } from "../data/sample";
import { normalise } from "../state/normalise";
import { setupTimer } from "../state/timer";
import { faults } from "../state/valid";
import { readSwitches, withSwitches } from "./urlSwitches";

it("asks for nothing without switches", () => {
  expect(readSwitches("?look=mono")).toEqual({
    moment: null,
    gallery: false,
    frozen: false,
    settingsOpen: false,
    idleMs: undefined,
    drowsyMs: undefined,
    focus: { index: null, scrubbing: false, setting: null, preset: null },
    undo: null,
    data: { link: undefined, linkReason: undefined, staleSec: undefined, volumeUnknown: false, notice: null },
  });
});

it("reads every switch", () => {
  expect(readSwitches("?moment=vol&gallery=mascots&freeze=1&settings=1&idle=3&drowsy=0.5&focus=0&scrub=1&open=break&preset=2&undo=skip&link=attention&reason=not_paired&stale=180&volume=unknown")).toEqual({
    moment: "vol",
    gallery: true,
    frozen: true,
    settingsOpen: true,
    idleMs: 3000,
    drowsyMs: 500,
    focus: { index: 0, scrubbing: true, setting: "break", preset: 2 },
    undo: "skip",
    data: { link: "attention", linkReason: "not_paired", staleSec: 180, volumeUnknown: true, notice: null },
  });
});

it.each(["0", "-2", "soon", "", "Infinity"])("takes no wait from %j", (value) => {
  const { idleMs, drowsyMs } = readSwitches(`?idle=${value}&drowsy=${value}`);
  expect([idleMs, drowsyMs]).toEqual([undefined, undefined]);
});

it("knows no undo but that of a skip", () => expect(["?undo=1", "?undo=", "?undo=stop"].map((search) => readSwitches(search).undo)).toEqual([null, null, null]));

describe("withSwitches", () => {
  const shown = (search: string) => withSwitches(SAMPLE, readSwitches(search).data);

  it("leaves the data alone without a switch, or with one it does not know", () => {
    expect(shown("?look=mono")).toBe(SAMPLE);
    expect(shown("?link=lost&stale=soon&volume=5&reason=x")).toBe(SAMPLE);
  });

  it.each(["connecting", "pairing", "attention", "unreachable", "off"])("link=%s says so, and the PC cannot be used", (link) => {
    expect(shown(`?link=${link}`)).toMatchObject({ pcOn: false, link });
  });

  it("gives a reason only where a person has to do something", () => {
    expect(shown("?link=attention&reason=device_storage").linkReason).toBe("device_storage");
    expect(shown("?link=unreachable&reason=device_storage").linkReason).toBeUndefined();
    expect(shown("?link=ok")).toMatchObject({ pcOn: true, link: "ok" });
  });

  it("stale leaves the names and no reading", () => {
    const { staleSec, stats } = shown("?stale=180");
    expect(staleSec).toBe(180);
    expect([stats.cpuLoad, stats.ramUsedGb, stats.gpus[0]?.load, stats.gpus[0]?.tempC, stats.engines.length]).toEqual([undefined, undefined, undefined, undefined, 0]);
    expect(stats.gpus.map((gpu) => gpu.name)).toEqual(SAMPLE.stats.gpus.map((gpu) => gpu.name));
  });

  it("volume=unknown is not a volume of 0", () => expect(shown("?volume=unknown").media).toMatchObject({ volume: 0, volumeKnown: false }));

  it("moment=done and moment=stop keep what the timer shows up, during a session", () => {
    expect(shown("?moment=done").pomodoro.turned).toEqual({ to: "work", round: 1 });
    expect(shown("?moment=stop").pomodoro.confirmStop).toBe(true);
    const setup = { ...SAMPLE, pomodoro: setupTimer(SAMPLE.pomodoro) };
    expect(withSwitches(setup, readSwitches("?moment=stop").data)).toBe(setup);
    for (const moment of ["done", "stop"]) expect(faults(shown(`?moment=${moment}`))).toEqual([]);
  });

  it("makes nothing that the one door for data would change", () => {
    const data = shown("?link=attention&reason=not_paired&stale=180&volume=unknown");
    expect(normalise(data)).toEqual(data);
  });
});
