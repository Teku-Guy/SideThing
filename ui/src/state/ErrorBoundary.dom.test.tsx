// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../components/ErrorBoundary";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("shows a message in place of a broken screen, and tries again on another one", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const Screen = ({ broken }: { broken: boolean }) => {
    if (broken) throw new Error("broken");
    return <p>All well</p>;
  };
  const show = (resetKey: string, broken: boolean) => (
    <ErrorBoundary resetKey={resetKey}>
      <Screen broken={broken} />
    </ErrorBoundary>
  );
  const { rerender } = render(show("now mono", true));
  expect(screen.getByRole("alert").textContent).toMatch(/Something went wrong on this screen/);
  rerender(show("now mono", false));
  expect(screen.queryByText("All well")).toBeNull();
  rerender(show("stats mono", false));
  expect(screen.getByText("All well")).toBeTruthy();
});

it("around the whole app, tries again on the next button", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  let broken = true;
  const Whole = () => {
    if (broken) throw new Error("broken");
    return <p>All well</p>;
  };
  render(
    <ErrorBoundary>
      <Whole />
    </ErrorBoundary>,
  );
  fireEvent.keyDown(window, { key: "1" });
  expect(screen.getByRole("alert")).toBeTruthy();
  broken = false;
  fireEvent.keyDown(window, { key: "1" });
  expect(screen.getByText("All well")).toBeTruthy();
});
