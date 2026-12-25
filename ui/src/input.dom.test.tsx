// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PEEK_MS, useCarThingInput, type CarThingInput } from "./input";

const heard = { onButton: vi.fn(), onPeek: vi.fn(), onPeekEnd: vi.fn() } satisfies CarThingInput;
function Page() {
  useCarThingInput(heard);
  return (
    <>
      <button type="button">Next</button>
      <div data-settings>
        <p>List</p>
      </div>
    </>
  );
}
const down = (key: string) => fireEvent.keyDown(window, { key });
const up = (key: string) => fireEvent.keyUp(window, { key });

beforeEach(() => {
  vi.useFakeTimers();
  render(<Page />);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("the top buttons", () => {
  it("the last one down wins", () => {
    down("2");
    down("3");
    up("2");
    up("3");
    expect(heard.onButton.mock.calls).toEqual([[2]]);
  });

  it("a second one ends the peek of the first, which was not let go", () => {
    down("2");
    act(() => vi.advanceTimersByTime(PEEK_MS));
    down("3");
    expect(heard.onPeekEnd.mock.calls).toEqual([[1, true]]);
    up("3");
    up("2");
    expect(heard.onPeekEnd).toHaveBeenCalledTimes(1);
    expect(heard.onButton.mock.calls).toEqual([[2]]);
  });
});

it.each(["Enter", "ArrowRight", "Escape", "m", "1"])("%s takes the browser's focus off what was touched last", (key) => {
  const next = document.querySelector("button")!;
  next.focus();
  expect(document.activeElement).toBe(next);
  down(key);
  expect(document.activeElement).toBe(document.body);
});

describe("a finger's moves", () => {
  /** True when the page kept the move from the browser. */
  const taken = (target: Element, dx: number, dy: number) => {
    fireEvent.touchStart(target, { touches: [{ clientX: 400, clientY: 200 }] });
    return !fireEvent.touchMove(target, { touches: [{ clientX: 400 + dx, clientY: 200 + dy }] });
  };

  it("are kept from the browser when they go sideways, but not up or down, nor in Settings", () => {
    const button = document.querySelector("button")!;
    expect(taken(button, -60, 5)).toBe(true);
    expect(taken(button, 5, -60)).toBe(false);
    expect(taken(document.querySelector("p")!, -60, 5)).toBe(false);
  });
});
