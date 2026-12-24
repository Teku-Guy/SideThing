// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GAP_MAX_MS } from "./antics";
import { Mascot } from "./Mascot";
import { useTalkingMood } from "./useTalkingMood";

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const data = () => document.querySelector<HTMLElement>("[data-mascot]")!.dataset;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Waits, in small steps, until an antic plays. */
function untilAntic() {
  for (let waited = 0; waited <= GAP_MAX_MS && !data().antic; waited += 100) wait(100);
  expect(data().antic).toBeTruthy();
}

describe("Mascot", () => {
  it("drops an antic for a tap, and starts the hop over for each one", () => {
    const { rerender } = render(<Mascot kind="mochi" antics taps={0} />);
    expect(data().hop).toBeUndefined();
    untilAntic();
    rerender(<Mascot kind="mochi" antics taps={1} />);
    expect(data().antic).toBeUndefined();
    const first = data().hop;
    expect(first).toBeTruthy();
    wait(200);
    rerender(<Mascot kind="mochi" antics taps={2} />);
    const second = data().hop;
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
    // Its own full length, counted from the second tap.
    wait(500);
    expect(data().hop).toBe(second);
    wait(100);
    expect(data().hop).toBeUndefined();
    // The antic it dropped does not come back.
    expect(data().antic).toBeUndefined();
  });

  it("hops when `hop` turns true, once, and once for a tap that turns it true as well", () => {
    const { rerender } = render(<Mascot kind="mochi" />);
    rerender(<Mascot kind="mochi" hop taps={1} />);
    const first = data().hop;
    expect(first).toBeTruthy();
    rerender(<Mascot kind="mochi" hop taps={2} />);
    expect(data().hop).not.toBe(first);
    wait(600);
    rerender(<Mascot kind="mochi" taps={2} />);
    expect(data().hop).toBeUndefined();
  });

  it("changes its pose at the bottom of a squash", () => {
    const { rerender } = render(<Mascot kind="mochi" state="idle" />);
    rerender(<Mascot kind="mochi" state="music" />);
    expect([data().state, data().swap]).toEqual(["idle", "true"]);
    wait(110);
    expect([data().state, data().swap]).toEqual(["music", "true"]);
    wait(110);
    expect([data().state, data().swap]).toEqual(["music", undefined]);
  });

  it("changes at once when it is held still", () => {
    const { rerender } = render(<Mascot kind="mochi" state="idle" still />);
    rerender(<Mascot kind="mochi" state="music" still />);
    expect([data().state, data().swap]).toEqual(["music", undefined]);
  });
});

describe("useTalkingMood", () => {
  function Talker({ says }: { says: string | null }) {
    return <p>{useTalkingMood("nap", says)}</p>;
  }
  it("is awake while it speaks and for two seconds after", () => {
    const { container, rerender } = render(<Talker says={null} />);
    expect(container.textContent).toBe("nap");
    rerender(<Talker says="Hi there!" />);
    expect(container.textContent).toBe("idle");
    wait(5000);
    rerender(<Talker says={null} />);
    wait(1900);
    expect(container.textContent).toBe("idle");
    wait(200);
    expect(container.textContent).toBe("nap");
  });
});
