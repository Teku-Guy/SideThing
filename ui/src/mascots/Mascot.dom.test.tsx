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
  it("drops an antic for a tap, and answers each tap in another way, three by turns", () => {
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
    expect(second).toBe("giggle");
    // Its own full length, counted from the second tap.
    wait(700);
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
    wait(800);
    expect(data().hop).toBeUndefined();
    rerender(<Mascot kind="mochi" taps={2} />);
    expect(data().hop).toBeUndefined();
  });

  it("answers taps with a jump, a giggle and a proud stretch, and then a jump again", () => {
    const { rerender } = render(<Mascot kind="mochi" taps={0} />);
    const answers = [1, 2, 3, 4].map((taps) => {
      rerender(<Mascot kind="mochi" taps={taps} />);
      return data().hop;
    });
    expect(answers.map((name) => (name === "again" ? "once" : name))).toEqual(["once", "giggle", "proud", "once"]);
  });

  it("reacts once for each count, over an antic, and not to old news", () => {
    const { rerender } = render(<Mascot kind="mochi" antics react={{ reaction: "nod", count: 1 }} />);
    expect(data().react).toBeUndefined();
    untilAntic();
    rerender(<Mascot kind="mochi" antics react={{ reaction: "nod", count: 2 }} />);
    expect([data().react, data().antic]).toEqual(["nod", undefined]);
    wait(1000);
    expect(data().react).toBeUndefined();
    rerender(<Mascot kind="mochi" antics react={{ reaction: "nod", count: 2 }} />);
    expect(data().react).toBeUndefined();
  });

  it("ends a reaction for a touch, but keeps one that comes in during a touch until after it", () => {
    const { rerender } = render(<Mascot kind="mochi" hop={0} />);
    rerender(<Mascot kind="mochi" hop={0} react={{ reaction: "stand", count: 1 }} />);
    expect(data().react).toBe("stand");
    rerender(<Mascot kind="mochi" hop={1} react={{ reaction: "stand", count: 1 }} />);
    expect([data().hop !== undefined, data().react]).toEqual([true, undefined]);
    rerender(<Mascot kind="mochi" hop={1} react={{ reaction: "bounce", count: 2 }} />);
    expect(data().react).toBeUndefined();
    wait(600);
    expect([data().hop, data().react]).toEqual([undefined, "bounce"]);
    wait(900);
    expect(data().react).toBeUndefined();
  });

  it("reacts over the squash of a new mood, and worries before it feels the heat", () => {
    const { rerender } = render(<Mascot kind="mochi" state="idle" />);
    rerender(<Mascot kind="mochi" state="hot" react={{ reaction: "fan", count: 1 }} />);
    expect([data().react, data().swap]).toEqual(["fan", undefined]);
    wait(110);
    expect(data().state).toBe("hot");
    expect(document.querySelector(".cn-worried")).not.toBeNull();
    wait(1800);
    wait(220);
    expect(document.querySelector(".cn-worried")).toBeNull();
    expect(data().state).toBe("hot");
  });

  it("walks no further than there is room, and not at all where there is none", () => {
    // Always the last of the choices, which for an idle buddy is the walk.
    const random = vi.spyOn(Math, "random").mockReturnValue(0.999);
    const { unmount } = render(<Mascot kind="mochi" antics walkRoom={() => 20} />);
    wait(GAP_MAX_MS);
    expect(data().antic).toBe("walk");
    expect(document.querySelector<HTMLElement>("[data-mascot]")!.style.getPropertyValue("--cn-walk")).toBe("20px");
    unmount();
    render(<Mascot kind="mochi" antics walkRoom={() => 5} />);
    wait(GAP_MAX_MS);
    expect(data().antic).toBe("look-around");
    random.mockRestore();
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
