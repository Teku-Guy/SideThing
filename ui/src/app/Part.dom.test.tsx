// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../App";
import type * as mono from "../looks/mono";
import type * as glance from "../moments/Glance";
import type * as volume from "../moments/VolumeOverlay";

const { broken } = vi.hoisted(() => ({
  broken: (): never => {
    throw new Error("broken");
  },
}));
vi.mock("../looks/mono", async (original) => ({ ...(await original<typeof mono>()), Tabs: broken, Backdrop: broken }));
vi.mock("../moments/Glance", async (original) => ({ ...(await original<typeof glance>()), Glance: broken }));
vi.mock("../moments/VolumeOverlay", async (original) => ({ ...(await original<typeof volume>()), VolumeOverlay: broken }));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("the screen stays when the tabs, the backdrop and an overlay all break", () => {
  history.replaceState(null, "", "/?look=mono&screen=now&buddyShows=off&moment=vol");
  render(<App />);
  const main = document.querySelector("main")!;
  expect(main.textContent).toContain("Night Drive");
  // In its own row, though there are no tabs above it.
  expect(main.className).toContain("row-start-2");
  // Their messages would be drawn over it, so they are hidden.
  const messages = screen.getAllByRole("alert");
  expect(messages).toHaveLength(3);
  for (const message of messages) expect(message.parentElement!.className).toContain("[&>[role=alert]]:hidden");
});

it("a part that fills the stage shows the message in its place", () => {
  history.replaceState(null, "", "/?look=mono&screen=now&buddyShows=off&moment=glance");
  render(<App />);
  const filling = screen.getAllByRole("alert").filter((message) => message.parentElement!.className.includes("inset-0"));
  expect(filling).toHaveLength(1);
  // The screen behind a cover that fills the stage is not drawn at all.
  expect(document.querySelector("main")!.textContent).not.toContain("Night Drive");
});
