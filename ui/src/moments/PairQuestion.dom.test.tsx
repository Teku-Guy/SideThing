// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { pairQuestion } from "../data/words";
import { PairQuestion } from "./PairQuestion";

afterEach(cleanup);

test("the prompt names the PC and starts on Not now", () => {
  const onAnswer = vi.fn();
  render(<PairQuestion pc="desktop" replaces={false} choice="no" waiting={false} stuck={false} onAnswer={onAnswer} />);
  expect(screen.getByRole("alertdialog").getAttribute("aria-label")).toMatch(/^Pair with Desktop\?/);
  expect(screen.getByText("Not now").hasAttribute("data-focus")).toBe(true);
  expect(screen.getByText("Pair").hasAttribute("data-focus")).toBe(false);
  fireEvent.click(screen.getByText("Pair"));
  fireEvent.click(screen.getByText("Not now"));
  expect(onAnswer.mock.calls).toEqual([[true], [false]]);
});

test("after a yes it says that it is pairing, and yes cannot be pressed twice", () => {
  const onAnswer = vi.fn();
  const { container } = render(<PairQuestion pc="desktop" replaces={false} choice="yes" waiting stuck={false} onAnswer={onAnswer} />);
  expect(container.querySelector("[data-pair-note]")?.textContent).toBe("Pairing…");
  fireEvent.click(screen.getByText("Pair"));
  expect(onAnswer).not.toHaveBeenCalled();
});

test("a prompt that stays after a yes says where it has to be answered", () => {
  const { container } = render(<PairQuestion pc="desktop" replaces={false} choice="yes" waiting stuck onAnswer={() => {}} />);
  expect(container.querySelector("[data-pair-note]")?.textContent).toMatch(/on the device itself/);
  expect((screen.getByText("Pair") as HTMLButtonElement).disabled).toBe(false);
});

test("the words say when a pairing is replaced, and do without a name", () => {
  expect(pairQuestion("desktop", true).line).toBe("This replaces the pairing the device has for Desktop now.");
  expect(pairQuestion("  ", false).title).toBe("Pair with this PC?");
});
