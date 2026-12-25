import { describe, expect, it } from "vitest";
import { SAMPLE } from "./sample";
import {
  amount,
  busiest,
  cpuDetail,
  engineLine,
  enginesToShow,
  gpuDetail,
  gpusToShow,
  HOT_C,
  HOT_LOAD,
  isHot,
  isWriting,
  loadShare,
  percent,
  ramDetail,
  ramPercent,
  reading,
  shortGpuName,
  temperature,
  whole,
} from "./stats";
import type { Engine, Gpu, Stats } from "./types";

const ODD = [undefined, Number.NaN, Number.POSITIVE_INFINITY, -5];
const gpu = (over: Partial<Gpu> = {}): Gpu => ({ name: "GPU 0", history: [], load: 40, usedGb: 21.4, totalGb: 24, watts: 312, tempC: 71, ...over });
const engine = (over: Partial<Engine> = {}): Engine => ({ name: "Basalt", running: true, tokensPerSec: 42.6, ...over });
const stats = (over: Partial<Stats> = {}): Stats => ({ ...SAMPLE.stats, ...over });

describe("isHot", () => {
  it("is hot from the load or from the temperature", () => {
    expect(isHot({ load: HOT_LOAD, tempC: 40 })).toBe(true);
    expect(isHot({ load: HOT_LOAD - 0.1, tempC: 40 })).toBe(false);
    expect(isHot({ load: 5, tempC: HOT_C })).toBe(true);
    expect(isHot({ load: 5, tempC: HOT_C - 0.1 })).toBe(false);
  });
  it("is never hot from a reading that is not known", () => {
    expect(isHot({ load: 84 })).toBe(false);
    for (const odd of ODD) expect(isHot({ load: odd as number, tempC: odd })).toBe(false);
    expect(isHot({ load: Number.NaN, tempC: 90 })).toBe(true);
  });
});

describe("percent, whole, reading and loadShare", () => {
  it("write and draw a load", () => {
    expect(percent(23)).toBe("23%");
    expect(percent(22.5)).toBe("23%");
    expect(percent(0)).toBe("0%");
    expect(whole(87.4)).toBe("87");
    expect(reading(87.4)).toBe(87.4);
    expect(loadShare(25)).toBe(0.25);
  });
  it("stop at 100", () => {
    expect(percent(1e9)).toBe("100%");
    expect(whole(140)).toBe("100");
    expect(loadShare(250)).toBe(1);
  });
  it("say a load is not known, and draw nothing for it", () => {
    for (const odd of ODD) {
      expect(percent(odd)).toBe("–");
      expect(whole(odd)).toBe("–");
      expect(reading(odd)).toBeUndefined();
      expect(loadShare(odd)).toBe(0);
    }
  });
});

describe("amount", () => {
  it("has one decimal at most", () => {
    expect(amount(21.24)).toBe("21.2");
    expect(amount(32)).toBe("32");
    expect(amount(31.96)).toBe("32");
    expect(amount(0)).toBe("0");
  });
  it("is never more than the whole it is part of, nor wider than a card", () => {
    expect(amount(40, 24)).toBe("24");
    expect(amount(40, 0)).toBe("40");
    expect(amount(1e30)).toBe("9999");
  });
  it("says when it is not known", () => {
    for (const odd of ODD) expect(amount(odd, 24)).toBe("–");
  });
});

describe("temperature", () => {
  it("is whole degrees, or nothing", () => {
    expect(temperature({ tempC: 70.6 })).toBe("71°");
    expect(temperature({ tempC: 1e6 })).toBe("150°");
    for (const odd of ODD) expect(temperature({ tempC: odd })).toBe("");
  });
});

describe("gpuDetail", () => {
  it("puts the temperature first", () => {
    expect(gpuDetail(gpu())).toBe("71° · 21.4 of 24 GB");
    expect(gpuDetail(gpu(), { withWatts: true })).toBe("71° · 21.4 of 24 GB · 312 W");
  });
  it("leaves out what is not known", () => {
    for (const odd of ODD) {
      expect(gpuDetail(gpu({ tempC: odd, watts: odd as number }), { withWatts: true })).toBe("21.4 of 24 GB");
      expect(gpuDetail(gpu({ usedGb: odd as number }))).toBe("71° · – of 24 GB");
      expect(gpuDetail(gpu({ totalGb: odd as number }))).toBe("71° · 21.4 GB");
      expect(gpuDetail(gpu({ tempC: odd, usedGb: odd as number, totalGb: odd as number }))).toBe("–");
    }
    expect(gpuDetail(gpu({ totalGb: 0 }))).toBe("71° · 21.4 GB");
  });
  it("never uses more memory than there is", () => {
    expect(gpuDetail(gpu({ usedGb: 900 }))).toBe("71° · 24 of 24 GB");
  });
});

describe("cpuDetail and ramDetail", () => {
  it("write the line under the figure", () => {
    expect(cpuDetail({ cpuThreads: 16 })).toBe("16 threads");
    expect(cpuDetail({ cpuThreads: 1 })).toBe("1 thread");
    expect(ramDetail({ ramTotalGb: 31.9 })).toBe("of 31.9 GB");
  });
  it("say when it is not known", () => {
    for (const odd of [...ODD, 0]) {
      expect(cpuDetail({ cpuThreads: odd as number })).toBe("–");
      expect(ramDetail({ ramTotalGb: odd as number })).toBe("–");
    }
  });
});

describe("ramPercent", () => {
  it("is the share used, 0 to 100", () => {
    expect(ramPercent({ ramUsedGb: 8, ramTotalGb: 32 })).toBe(25);
    expect(ramPercent({ ramUsedGb: 0, ramTotalGb: 32 })).toBe(0);
    expect(ramPercent({ ramUsedGb: 64, ramTotalGb: 32 })).toBe(100);
  });
  it("is not known without both numbers", () => {
    for (const odd of ODD) {
      expect(ramPercent({ ramUsedGb: odd as number, ramTotalGb: 32 })).toBeUndefined();
      expect(ramPercent({ ramUsedGb: 8, ramTotalGb: odd as number })).toBeUndefined();
    }
    expect(ramPercent({ ramUsedGb: 0, ramTotalGb: 0 })).toBeUndefined();
  });
});

describe("gpusToShow", () => {
  const idle = gpu({ name: "idle", load: 3, tempC: 40 });
  const cool = gpu({ name: "cool", load: 10, tempC: 45 });
  const full = gpu({ name: "full", load: 100, tempC: 60 });
  const warm = gpu({ name: "warm", load: 30, tempC: 84 });
  const names = (list: Gpu[], max?: number) => gpusToShow({ gpus: list }, max).shown.map((one) => one.name);

  it("keeps the machine's order while they all fit", () => {
    expect(gpusToShow({ gpus: [idle, full] })).toEqual({ shown: [idle, full], more: 0 });
  });
  it("puts the hot and busy ones first when they do not", () => {
    expect(names([idle, cool, full, warm])).toEqual(["full", "warm"]);
    expect(gpusToShow({ gpus: [idle, cool, full, warm] }).more).toBe(2);
    expect(names([full, gpu({ name: "same", load: 100, tempC: 70 }), idle], 1)).toEqual(["same"]);
    expect(names([gpu({ name: "a" }), gpu({ name: "b" }), gpu({ name: "c" })])).toEqual(["a", "b"]);
  });
  it("puts one with no readings last, and does not reorder the data", () => {
    const list = [gpu({ name: "odd", load: Number.NaN, tempC: undefined }), idle, cool];
    expect(names(list)).toEqual(["cool", "idle"]);
    expect(list[0]?.name).toBe("odd");
  });
  it("survives an empty or missing list and an odd number of places", () => {
    expect(gpusToShow({ gpus: [] })).toEqual({ shown: [], more: 0 });
    expect(gpusToShow({ gpus: undefined as never })).toEqual({ shown: [], more: 0 });
    for (const odd of [Number.NaN, -1, 0]) expect(gpusToShow({ gpus: [idle] }, odd)).toEqual({ shown: [], more: 1 });
  });
});

describe("enginesToShow", () => {
  const off = engine({ name: "off", running: false });
  const ready = engine({ name: "ready", tokensPerSec: 0 });
  const writing = engine({ name: "writing" });
  it("counts an engine as writing only when it is up with a rate that is not 0", () => {
    expect(isWriting(writing)).toBe(true);
    for (const over of [{ running: false }, { tokensPerSec: 0 }, { tokensPerSec: 0.04 }, { tokensPerSec: undefined }]) expect(isWriting(engine(over))).toBe(false);
  });

  it("keeps the order while they all fit", () => {
    expect(enginesToShow({ engines: [off, writing] })).toEqual({ shown: [off, writing], more: 0 });
  });
  it("puts the ones writing first, then the ones up, when they do not", () => {
    expect(enginesToShow({ engines: [off, ready, writing] })).toEqual({ shown: [writing, ready], more: 1 });
    expect(enginesToShow({ engines: [off, ready] }, 1)).toEqual({ shown: [ready], more: 1 });
  });
  it("survives an empty or missing list", () => {
    expect(enginesToShow({ engines: [] })).toEqual({ shown: [], more: 0 });
    expect(enginesToShow({ engines: undefined as never })).toEqual({ shown: [], more: 0 });
  });
});

describe("busiest", () => {
  it("counts the CPU, the memory, then the GPUs", () => {
    expect(busiest(SAMPLE.stats)).toBe(2);
    expect(busiest(stats({ cpuLoad: 99 }))).toBe(0);
    expect(busiest(stats({ gpus: [] }))).toBe(1);
    expect(busiest(stats({ gpus: [gpu({ load: 1 }), gpu({ load: 90 })] }))).toBe(3);
  });
  it("points into the GPUs that are drawn, not the whole list", () => {
    const many = stats({ gpus: [gpu({ load: 1 }), gpu({ load: 2 }), gpu({ load: 3 }), gpu({ load: 100 })] });
    expect(busiest(many)).toBe(2);
    expect(gpusToShow(many).shown[0]?.load).toBe(100);
    expect(busiest(many, 0)).toBe(1);
  });
  it("is the first with nothing known", () => {
    expect(busiest(stats({ cpuLoad: Number.NaN, ramTotalGb: 0, gpus: [] }))).toBe(0);
    expect(busiest(stats({ cpuLoad: 100, ramUsedGb: 900, gpus: [gpu({ load: 1e9 })] }))).toBe(0);
  });
});

describe("shortGpuName", () => {
  it.each([
    ["NVIDIA GeForce RTX 4090", "RTX 4090"],
    ["NVIDIA GeForce RTX 4080 Laptop GPU", "RTX 4080 Laptop"],
    ["NVIDIA RTX A2000", "RTX A2000"],
    ["NVIDIA TITAN RTX", "TITAN RTX"],
    ["AMD Radeon RX 7900 XTX", "RX 7900 XTX"],
    ["AMD Radeon(TM) Graphics", "Radeon Graphics"],
    ["Intel(R) Arc(TM) A770 Graphics", "Arc A770 Graphics"],
    ["Intel Corporation UHD Graphics 770", "UHD Graphics 770"],
    ["GPU 0", "GPU 0"],
    ["NVIDIA", "NVIDIA"],
    ["NVIDIA GPU", "GPU"],
    ["Intelligent Thing 9", "Intelligent Thing 9"],
  ])("%s is %s", (name, short) => {
    expect(shortGpuName(name)).toBe(short);
  });
  it("has a word for a missing name, and leaves a long one for the look to cut", () => {
    expect(shortGpuName("  ")).toBe("GPU");
    expect(shortGpuName(undefined)).toBe("GPU");
    expect(shortGpuName(`NVIDIA ${"x".repeat(200)}`)).toBe("x".repeat(200));
  });
});

describe("engineLine", () => {
  it("says what the engine does", () => {
    expect(engineLine(engine())).toBe("42.6 tok/s");
    expect(engineLine(engine({ tokensPerSec: 0 }))).toBe("Ready");
    expect(engineLine(engine({ running: false }))).toBe("Not running");
  });
  it("is ready when the rate is odd, and never writes 0 tok/s", () => {
    for (const odd of [...ODD, 0.04]) expect(engineLine(engine({ tokensPerSec: odd }))).toBe("Ready");
    expect(engineLine(engine({ tokensPerSec: 1e12 }))).toBe("9999 tok/s");
  });
});

it("writes a reading that nobody reported as not known, never as 0", () => {
  const gpu = { name: "RTX 4090", history: [], load: undefined, usedGb: undefined, totalGb: undefined, watts: undefined };
  const stats = { ...SAMPLE.stats, cpuLoad: undefined, cpuThreads: undefined, ramUsedGb: undefined, ramTotalGb: undefined, gpus: [gpu] };
  expect([percent(stats.cpuLoad), cpuDetail(stats), amount(stats.ramUsedGb), ramDetail(stats), percent(ramPercent(stats)), gpuDetail(gpu)]).toEqual(Array(6).fill("–"));
  expect([isHot(gpu), busiest(stats)]).toEqual([false, 0]);
});
