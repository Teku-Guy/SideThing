// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULTS, type Settings } from "../settings";
import { startPage, stepPage, type PageEvent, type PageState } from "./model";
import { ROWS, valuesOf } from "./rows";
import { SettingsPage } from "./SettingsPage";

let page: PageState | null;
let send: (event: PageEvent) => void;

function Page({ settings }: { settings: Settings }) {
  const [state, setState] = useState<PageState | null>(() => startPage(ROWS, valuesOf(settings)));
  page = state;
  send = (event) => {
    if (!state) return;
    const result = stepPage(ROWS, state, event, Date.now());
    setState(result.close ? null : result.state);
  };
  return <SettingsPage rows={ROWS} state={state} onEvent={(event) => send(event)} />;
}
const open = (over: Partial<Settings> = {}) => render(<Page settings={{ ...DEFAULTS, ...over }} />);
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Settings by touch", () => {
  it.each(["Done", "Back"])("keeps a version picked with the arrows on %s", (way) => {
    open();
    tap(/^Buddy version/);
    tap("Next Buddy version");
    tap(way === "Back" ? /Back/ : way);
    expect(page).toMatchObject({ mode: "list", values: { buddyVersion: 1 } });
  });

  it("switches Mode and Buddies with one tap each", () => {
    open();
    tap(/^Mode/);
    tap(/^Buddies/);
    expect(page).toMatchObject({ mode: "list", values: { mode: 1, buddyShows: 1 } });
  });

  it("closes from the list with the Back on the screen", () => {
    open();
    tap(/Back/);
    expect(page).toBeNull();
  });

  it("resets with a tap on Reset, but not with one that comes too soon", () => {
    open({ look: "mono" });
    tap(/^Reset settings/);
    tap("Reset");
    expect(page!.values.look).toBe(1);
    vi.advanceTimersByTime(600);
    tap("Reset");
    expect(page!.values.look).toBe(0);
    // Now there is nothing left to reset, and it does not ask.
    tap(/^Reset settings/);
    expect(screen.queryByText("Reset them all?")).toBeNull();
  });
});

describe("the card beside the list", () => {
  it("is about the row in front, with the look drawn only on Look and the buddy only on its rows", () => {
    const { container } = open();
    for (const row of ROWS) {
      expect(screen.getByText(row.about!(page!.values))).toBeTruthy();
      expect(container.querySelectorAll("[data-look]").length).toBe(row.id === "look" ? 1 : 0);
      expect(container.querySelectorAll("[data-mascot]").length).toBe(["buddyShows", "buddy", "buddyVersion"].includes(row.id) ? 1 : 0);
      act(() => send({ type: "turn", steps: 1 }));
    }
  });
});
