// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CornerBuddy } from "./CornerBuddy";

/** The small buddy on a stage of its own, whose tile and controls the test lays out. */
type Box = [x: number, y: number, width: number, height: number];
const boxes = new Map<string, Box>();
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const buddy = () => document.querySelector<HTMLElement>("[data-buddy]");
const place = () => buddy()?.style.transform;
const line = () => document.querySelector('[data-buddy] [role="status"]')?.textContent ?? null;

function Screen({ spot = true, quiet, screen = "deck", ...props }: { spot?: boolean; quiet?: boolean; screen?: string } & Partial<Parameters<typeof CornerBuddy>[0]>) {
  return (
    <div data-stage data-box="stage" data-look="mono" data-screen={screen} style={{ "--st-buddy-display": "none" } as React.CSSProperties}>
      <main>
        <div data-box="spot" data-buddy-spot={spot || undefined} data-buddy-quiet={quiet || undefined} />
        <button data-box="button">Play</button>
      </main>
      <CornerBuddy kind="mochi" mood="idle" still={false} {...props} />
    </div>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve() } });
  Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([new DOMRect()] as unknown as DOMRectList);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return new DOMRect(...(boxes.get((this as HTMLElement).dataset?.box ?? "") ?? [0, 0, 0, 0]));
  });
  boxes.clear();
  boxes.set("stage", [0, 0, 800, 480]).set("spot", [300, 300, 200, 60]);
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(document, "fonts");
  Reflect.deleteProperty(Range.prototype, "getClientRects");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("stays where it is for three seconds when its spot goes away, and longer while it leaves", () => {
  const { rerender } = render(<Screen />);
  const stood = place();
  expect(stood).toMatch(/^translate/);
  rerender(<Screen spot={false} />);
  wait(2900);
  expect(place()).toBe(stood);
  wait(200);
  expect(buddy()).toBeNull();
  rerender(<Screen />);
  rerender(<Screen spot={false} leaving mood="idle" />);
  wait(3500);
  expect(place()).toBe(stood);
  expect(document.querySelector<HTMLElement>("[data-mascot]")!.dataset.state).toBe("nap");
});

it("does not stay on a screen it did not stand on", () => {
  const { rerender } = render(<Screen />);
  rerender(<Screen spot={false} screen="now" />);
  expect(buddy()).toBeNull();
});

it("never stands on the tabs", () => {
  boxes.set("spot", [300, 80, 200, 60]);
  render(<Screen />);
  expect(place()).toBe("translate(362px, 52px)");
});

it("says nothing where the bubble would cover something to press, or where a screen wants it quiet", () => {
  const { rerender } = render(<Screen says="Nice work!" />);
  expect(line()).toBe("Nice work!");
  boxes.set("button", [0, 0, 800, 480]);
  rerender(<Screen says="Cooled down" />);
  expect(line()).toBeNull();
  boxes.delete("button");
  rerender(<Screen says="Basalt is done" quiet />);
  expect(line()).toBeNull();
});

it("does not name the track on the screen that shows it", () => {
  const { rerender } = render(<Screen says="♪ Night Drive" screen="stats" />);
  expect(line()).toBe("♪ Night Drive");
  rerender(<Screen says="♪ Night Drive" screen="now" />);
  expect(line()).toBeNull();
});
