// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useIdle } from "./useIdle";

const did = vi.fn();

/** A button under a display that takes over when idle, as the always-on display does. */
function Screen({ swallow = true }: { swallow?: boolean }) {
  const idle = useIdle(2000, swallow);
  return (
    <>
      <button onClick={() => did("click")} onPointerDown={() => did("down")} onPointerUp={() => did("up")}>
        tile
      </button>
      <p>{idle ? "asleep" : "awake"}</p>
    </>
  );
}
const onKey = (event: KeyboardEvent) => did(event.type);
const onWheel = () => did("wheel");
const finger = { pointerId: 5, isPrimary: true };
/** Everything a browser sends for one tap, in order. */
const tap = (pointerId = 5) => {
  const tile = screen.getByText("tile");
  const pointer = { ...finger, pointerId };
  fireEvent.pointerDown(tile, pointer);
  fireEvent.touchStart(tile);
  fireEvent.pointerUp(tile, pointer);
  fireEvent.touchEnd(tile);
  fireEvent.mouseDown(tile);
  fireEvent.mouseUp(tile);
  fireEvent.click(tile);
};
const sleep = () => {
  act(() => vi.advanceTimersByTime(2600));
  expect(screen.queryByText("asleep")).not.toBeNull();
};

beforeEach(() => {
  vi.useFakeTimers();
  // As input.ts listens: on the window, after the capturing listeners.
  addEventListener("keydown", onKey);
  addEventListener("keyup", onKey);
  addEventListener("wheel", onWheel);
});
afterEach(() => {
  cleanup();
  removeEventListener("keydown", onKey);
  removeEventListener("keyup", onKey);
  removeEventListener("wheel", onWheel);
  vi.useRealTimers();
  did.mockReset();
});

it("swallows the waking touch down to its click, and delivers the next one", () => {
  render(<Screen />);
  sleep();
  tap(5);
  expect(screen.queryByText("awake")).not.toBeNull();
  expect(did).not.toHaveBeenCalled();
  tap(6);
  expect(did.mock.calls.flat()).toEqual(["down", "up", "click"]);
});

it("swallows the click of a long waking touch, however late it comes", () => {
  render(<Screen />);
  sleep();
  const tile = screen.getByText("tile");
  fireEvent.pointerDown(tile, finger);
  act(() => vi.advanceTimersByTime(1500));
  fireEvent.pointerUp(tile, finger);
  act(() => vi.advanceTimersByTime(1500));
  fireEvent.click(tile);
  expect(did).not.toHaveBeenCalled();
});

it("swallows a waking key with its release, and delivers the next press", () => {
  render(<Screen />);
  sleep();
  fireEvent.keyDown(window, { key: "Enter" });
  fireEvent.keyUp(window, { key: "Enter" });
  expect(did).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: "Enter" });
  fireEvent.keyUp(window, { key: "Enter" });
  expect(did.mock.calls.flat()).toEqual(["keydown", "keyup"]);
});

it("swallows the whole waking turn, and delivers the next one", () => {
  render(<Screen />);
  sleep();
  fireEvent.wheel(window);
  act(() => vi.advanceTimersByTime(100));
  fireEvent.wheel(window);
  expect(did).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(300));
  fireEvent.wheel(window);
  expect(did).toHaveBeenCalledTimes(1);
});

it("with swallow off it only says so, and leaves every input alone", () => {
  render(<Screen swallow={false} />);
  sleep();
  tap();
  expect(screen.queryByText("awake")).not.toBeNull();
  expect(did.mock.calls.flat()).toEqual(["down", "up", "click"]);
});
