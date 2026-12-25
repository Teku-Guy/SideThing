// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clockTime } from "../data/clock";
import type { ClockReading } from "../data/types";
import { useNow } from "./useNow";

const said = (hours: number, minutes: number, seconds = 0, utcOffsetMin = 0): ClockReading => ({ epochMs: Date.UTC(2026, 11, 23, hours, minutes, seconds), utcOffsetMin });
const show = (source: ClockReading | undefined, frozen = false) => renderHook(({ from }) => useNow(from, frozen), { initialProps: { from: source } });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  // The device after power-up. Nothing here may go by it.
  vi.setSystemTime(Date.UTC(2024, 0, 1, 0, 3));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useNow", () => {
  it("shows what the data said, whatever the system's clock reads", () => {
    expect(clockTime(show(said(14, 32, 18)).result.current)).toBe("2:32 PM");
  });

  it("is not known while the data says no time, and shows one as soon as it does", () => {
    const { result, rerender } = show(undefined);
    expect(result.current).toBeUndefined();
    wait(120_000);
    expect(result.current).toBeUndefined();
    rerender({ from: said(9, 15) });
    expect(clockTime(result.current)).toBe("9:15 AM");
    rerender({ from: undefined });
    expect(result.current).toBeUndefined();
  });

  it("counts on by itself, on the minute, and is the same object in between", () => {
    const { result, rerender } = show(said(14, 32, 18));
    const first = result.current;
    wait(41_000);
    rerender({ from: said(14, 32, 18) });
    expect(result.current).toBe(first);
    wait(1_100);
    expect(clockTime(result.current)).toBe("2:33 PM");
    wait(60_000);
    expect(clockTime(result.current)).toBe("2:34 PM");
    wait(10 * 3_600_000);
    expect(result.current).toMatchObject({ day: 24, weekday: 4, hours: 0, minutes: 34 });
  });

  it("does not go by the system's clock when that is set", () => {
    const { result } = show(said(14, 32, 18));
    vi.setSystemTime(Date.UTC(2031, 5, 1));
    wait(42_100);
    expect(clockTime(result.current)).toBe("2:33 PM");
  });

  it("takes a new reading from the moment it arrives: another moment, or another zone", () => {
    const { result, rerender } = show(said(14, 32, 18));
    wait(30_000);
    rerender({ from: said(20, 0, 50) });
    expect(clockTime(result.current)).toBe("8:00 PM");
    wait(10_100);
    expect(clockTime(result.current)).toBe("8:01 PM");
    // The clocks go forward: the same moment, an hour on.
    rerender({ from: said(20, 0, 50, 60) });
    expect(clockTime(result.current)).toBe("9:00 PM");
    wait(10_100);
    expect(clockTime(result.current)).toBe("9:01 PM");
  });

  it("stands still on a frozen page", () => {
    const { result } = show(said(14, 32, 18), true);
    wait(600_000);
    expect(clockTime(result.current)).toBe("2:32 PM");
    expect(vi.getTimerCount()).toBe(0);
  });
});
