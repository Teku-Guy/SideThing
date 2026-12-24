// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { holdProps } from "./holdProps";
import { useHold } from "./useHold";

const ran = vi.fn();

/** One held-only tile, which can be taken off the screen, and the dial. */
function Deck({ front = "deck", tile = true }: { front?: string | null; tile?: boolean }) {
  const hold = useHold(ran, () => front);
  return (
    <>
      {tile && <button {...holdProps({ id: "shutdown", hold: true }, { holdStart: hold.startByPointer, holdEnd: hold.end })}>tile</button>}
      <button onFocus={() => hold.startByDial("shutdown")}>dial</button>
      {hold.holding && <p>keep holding</p>}
    </>
  );
}
const finger = { pointerId: 5, buttons: 1, isPrimary: true, clientX: 50, clientY: 50 };
const press = () => fireEvent.pointerDown(screen.getByText("tile"), finger);
const dialDown = () => fireEvent.focus(screen.getByText("dial"));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const overlay = () => screen.queryByText("keep holding");

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom lays nothing out: say where the tile is.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  ran.mockReset();
});

it("runs the tile once when the finger stays down for 1.5 s", () => {
  render(<Deck />);
  press();
  wait(1490);
  expect(ran).not.toHaveBeenCalled();
  wait(100);
  expect(ran.mock.calls).toEqual([["shutdown"]]);
  expect(overlay()).toBeNull();
  wait(3000);
  expect(ran).toHaveBeenCalledTimes(1);
});

it("runs the tile when the dial stays down, and not when it comes up early", () => {
  render(<Deck />);
  dialDown();
  wait(1400);
  fireEvent.keyUp(window, { key: "Enter" });
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
  dialDown();
  wait(1600);
  expect(ran).toHaveBeenCalledTimes(1);
});

it("does not run when the finger comes up at 1.4 s", () => {
  render(<Deck />);
  press();
  wait(1400);
  fireEvent.pointerUp(screen.getByText("tile"), { ...finger, buttons: 0 });
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
});

it("does not run when the tile is gone and the finger comes up on the window", () => {
  const { rerender } = render(<Deck />);
  press();
  wait(300);
  rerender(<Deck tile={false} />);
  expect(overlay()).toBeNull();
  fireEvent.pointerUp(window, { ...finger, buttons: 0 });
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
});

it("hears the finger come up on the window, even with everything else as it was", () => {
  render(<Deck />);
  press();
  wait(300);
  fireEvent.pointerUp(window, { ...finger, buttons: 0 });
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
});

it.each([["touch", press], ["the dial", dialDown]])("does not run a hold by %s when something else comes in front", (_by, down) => {
  const { rerender } = render(<Deck />);
  down();
  wait(700);
  expect(overlay()).not.toBeNull();
  rerender(<Deck front={null} />);
  expect(overlay()).toBeNull();
  // Not even when it goes away again before the time is up.
  rerender(<Deck />);
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
});

it.each(["Escape", "m", "1"])("does not run a hold by touch or the dial after the key %s", (key) => {
  render(<Deck />);
  for (const down of [press, dialDown]) {
    down();
    wait(500);
    fireEvent.keyDown(window, { key });
    expect(overlay()).toBeNull();
    wait(3000);
  }
  expect(ran).not.toHaveBeenCalled();
});

it("does not run when the window loses focus or the page is hidden", () => {
  render(<Deck />);
  press();
  wait(500);
  fireEvent.blur(window);
  wait(3000);
  press();
  wait(500);
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange"));
  hidden.mockRestore();
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
});

it("does not run after a 20 px move, but does after a small one", () => {
  render(<Deck />);
  press();
  wait(300);
  fireEvent.pointerMove(screen.getByText("tile"), { ...finger, clientX: 70 });
  expect(overlay()).toBeNull();
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
  press();
  fireEvent.pointerMove(screen.getByText("tile"), { ...finger, clientX: 58 });
  wait(1600);
  expect(ran).toHaveBeenCalledTimes(1);
});

it("does not run when the page was stuck as the time ran out and the finger came up meanwhile", () => {
  render(<Deck />);
  press();
  wait(500);
  // The clock moves on without a tick, then one tick comes before the release is heard.
  vi.setSystemTime(Date.now() + 1500);
  wait(33);
  fireEvent.pointerUp(window, { ...finger, buttons: 0 });
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
});

it("shows nothing for the first moment, so a swipe or a tap flashes no overlay", () => {
  render(<Deck />);
  press();
  wait(180);
  expect(overlay()).toBeNull();
  wait(80);
  expect(overlay()).not.toBeNull();
});

it("does not start without a finger that is down", () => {
  render(<Deck />);
  press();
  fireEvent.pointerUp(window, finger);
  fireEvent.pointerDown(screen.getByText("tile"), { ...finger, button: 2 });
  wait(3000);
  expect(ran).not.toHaveBeenCalled();
});
