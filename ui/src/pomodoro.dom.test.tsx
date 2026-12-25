// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { bigTime, lengthStops, nextLine, presetStops, primaryLabel, roundLine } from "./data/pomodoro";
import * as mono from "./looks/mono";
import type { ScreenProps } from "./looks/registry";
import { loadLengths } from "./settings";

/**
 * The timer from the dial and the finger to the screen, through the whole app. A bare screen stands in
 * for the look's own, so this checks the rules and the wiring and not a layout. It draws what every
 * look must, with the names every look must use.
 */
vi.mock("./looks/mono", async (original) => ({
  ...(await original<typeof mono>()),
  Backdrop: undefined,
  Pomodoro: ({ pomodoro, focus, actions }: ScreenProps) => (
    <div>
      <output data-testid="timer">{JSON.stringify([pomodoro.state, pomodoro.phase, pomodoro.leftSec, focus?.index, focus?.setting ?? null])}</output>
      <p data-testid="preset">{String(focus?.preset)}</p>
      <p data-testid="undo">{String(focus?.undo)}</p>
      <p>{`${roundLine(pomodoro)}, ${nextLine(pomodoro)}, ${bigTime(pomodoro.leftSec).text}`}</p>
      {pomodoro.state === "setup" ? (
        <>
          {presetStops(pomodoro, focus).map((stop) => (
            <button key={stop.id} aria-label={stop.spoken} aria-pressed={stop.active} onClick={() => actions.usePreset(stop.id)}>{stop.label}</button>
          ))}
          {lengthStops(pomodoro, focus).map((stop) => (
            <div key={stop.which}>
              <button aria-label={stop.label} onClick={() => actions.openLength(stop.which)}>{stop.value}</button>
              {stop.open && <button disabled={!stop.canLess} onClick={() => actions.adjustLength(stop.which, -stop.step)}>Shorter</button>}
              {stop.open && <button disabled={!stop.canMore} onClick={() => actions.adjustLength(stop.which, stop.step)}>Longer</button>}
            </div>
          ))}
          <button onClick={() => actions.startSession()}>Start</button>
        </>
      ) : (
        <>
          <button onClick={() => actions.togglePomodoro()}>{primaryLabel(pomodoro)}</button>
          <button onClick={() => actions.skipPhase()}>Skip</button>
          <button onClick={() => actions.askStop()}>Stop</button>
        </>
      )}
    </div>
  ),
  Deck: ({ focus }: ScreenProps) => <output data-testid="deck">{String(focus?.tooShort)}</output>,
}));

const open = (query = "", on = "pomodoro", buddies = "off") => {
  history.replaceState(null, "", `/?${query}&look=mono&screen=${on}&buddyShows=${buddies}`);
  render(<App />);
};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const key = (name: string, times = 1) => {
  for (let i = 0; i < times; i++) {
    fireEvent.keyDown(window, { key: name });
    fireEvent.keyUp(window, { key: name });
  }
};
/** A press of the dial, and long enough after it that the next one is not the second half of a double press. */
const press = () => {
  key("Enter");
  wait(450);
};
const tap = (name: string) => {
  const button = screen.getByRole("button", { name });
  fireEvent.pointerDown(button, { pointerId: 5, isPrimary: true });
  fireEvent.pointerUp(button, { pointerId: 5, isPrimary: true });
  fireEvent.click(button);
};
const tapOn = (element: Element) => {
  fireEvent.pointerDown(element, { pointerId: 5, isPrimary: true });
  fireEvent.click(element);
};
/** The state, the phase, the seconds left rounded, the highlight and the open length. */
const shown = () => {
  const [state, phase, left, ...dial] = JSON.parse(screen.getByTestId("timer").textContent!) as [string, string, number, number | null, string | null];
  return [state, phase, Math.round(left), ...dial];
};
/** The highlighted preset, and the one that is marked as the timer's own. */
const presets = () => [
  screen.getByTestId("preset").textContent,
  screen.queryAllByRole("button", { pressed: true }).map((chip) => chip.textContent).join(),
];
const LONG = "Long focus, 50 minutes work, 10 minutes break";
const SHORT = "Short, 15 minutes work, 3 minutes break";
const moment = (name: "turn" | "stop" | "summary") => {
  const found = document.querySelector(`[data-moment="${name}"]`);
  return found?.closest("[data-leaving]") ? null : found;
};
const stageScreen = () => document.querySelector("[data-stage]")!.getAttribute("data-screen");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("before a session", () => {
  it("one press starts, with 25 and 5 minutes on a new device", () => {
    open();
    expect(shown()).toEqual(["setup", "work", 1500, 2, null]);
    press();
    expect(shown().slice(0, 2)).toEqual(["running", "work"]);
    wait(10_000);
    expect(shown()).toEqual(["running", "work", 1490, null, null]);
  });

  it("the dial sets work to 30 and the break to 10, and they are there again next time", () => {
    open();
    key("ArrowLeft", 2);
    press();
    expect(shown()).toEqual(["setup", "work", 1500, 0, "work"]);
    key("ArrowRight");
    press();
    expect(shown()).toEqual(["setup", "work", 1800, 1, null]);
    press();
    key("ArrowRight", 5);
    expect(screen.getByRole("button", { name: "Break length" }).textContent).toBe("10 min");
    press();
    expect(shown()).toEqual(["setup", "work", 1800, 2, null]);
    expect(loadLengths()).toEqual({ workMin: 30, breakMin: 10 });
    cleanup();
    open();
    expect(screen.getByRole("button", { name: "Work length" }).textContent).toBe("30 min");
    press();
    expect(document.body.textContent).toContain("Next: Break · 10 min");
  });

  it("turning back to a preset, a press and a press start a session of 50 and 10", () => {
    open();
    expect(presets()).toEqual(["undefined", "25 / 5"]);
    key("ArrowLeft", 4);
    expect([shown(), presets()]).toEqual([["setup", "work", 1500, null, null], ["1", "25 / 5"]]);
    press();
    expect([shown(), presets()]).toEqual([["setup", "work", 3000, 2, null], ["undefined", "50 / 10"]]);
    expect(loadLengths()).toEqual({ workMin: 50, breakMin: 10 });
    press();
    expect(shown().slice(0, 3)).toEqual(["running", "work", 3000]);
    expect(document.body.textContent).toContain("Next: Break · 10 min");
  });

  it("the second half of a double press on a preset does not start", () => {
    open("preset=1");
    key("Enter");
    wait(150);
    key("Enter");
    expect(shown()).toEqual(["setup", "work", 3000, 2, null]);
  });

  it("the dial stops at both ends, and a highlight on a preset goes back to Start by itself", () => {
    open();
    key("ArrowRight", 3);
    expect(shown().at(3)).toBe(2);
    key("ArrowLeft", 9);
    expect(presets()[0]).toBe("0");
    wait(15_000);
    expect([shown().at(3), presets()]).toEqual([2, ["undefined", "25 / 5"]]);
  });

  it("a finger uses a preset, also while a length is open, which closes it, and it is there again next time", () => {
    open("open=break");
    tap(SHORT);
    expect([shown(), presets()]).toEqual([["setup", "work", 900, 2, null], ["undefined", "15 / 3"]]);
    expect(screen.queryByRole("button", { name: "Longer" })).toBeNull();
    cleanup();
    open();
    expect([shown()[2], presets()[1]]).toEqual([900, "15 / 3"]);
    // One that is changed by hand is nobody's any more.
    tap("Break length");
    tap("Longer");
    expect(presets()[1]).toBe("");
    tap(LONG);
    expect(presets()[1]).toBe("50 / 10");
  });

  it("preset=2 puts the highlight on the third preset, and never during a session", () => {
    open("pomo=setup&preset=2&freeze=1");
    expect(presets()[0]).toBe("2");
    cleanup();
    open("pomo=work&preset=2");
    expect([shown().at(3), presets()[0]]).toEqual([null, "undefined"]);
  });

  it("a finger opens a length, steps it, and starts", () => {
    open();
    expect(screen.queryByRole("button", { name: "Longer" })).toBeNull();
    tap("Break length");
    tap("Longer");
    tap("Longer");
    tap("Shorter");
    expect(screen.getByRole("button", { name: "Break length" }).textContent).toBe("6 min");
    tap("Work length");
    // The dial has the length that the finger opened.
    key("ArrowLeft");
    expect(screen.getByRole("button", { name: "Work length" }).textContent).toBe("20 min");
    tap("Work length");
    expect(screen.queryByRole("button", { name: "Longer" })).toBeNull();
    tap("Start");
    expect(shown().slice(0, 3)).toEqual(["running", "work", 1200]);
  });

  it("Back closes a length and keeps it, and one left alone closes itself", () => {
    open("open=work");
    key("ArrowRight");
    key("Escape");
    expect(shown()).toEqual(["setup", "work", 1800, 0, null]);
    press();
    expect(shown().at(-1)).toBe("work");
    wait(15_000);
    expect(shown()).toEqual(["setup", "work", 1800, 2, null]);
  });

  it("keeps the work that was done, by day, and none of the session once it is over", () => {
    open();
    press();
    wait(100_000);
    // While it runs the session is kept, so that the page can go on with it.
    expect(localStorage.getItem("sidething.session")).toMatch(/"state":"running"/);
    tap("Stop");
    wait(500);
    press();
    expect(moment("summary")).not.toBeNull();
    expect(moment("summary")!.querySelector("[data-tally]")?.textContent).toBe("Today 1 min7 days 1 min");
    expect(localStorage.getItem("sidething.session")).toBeNull();
    const days = Object.values((JSON.parse(localStorage.getItem("sidething.focus")!) as { days: Record<string, { rounds: number; sec: number }> }).days);
    expect(days).toHaveLength(1);
    expect(days[0]!.rounds).toBe(0);
    expect(Math.abs(days[0]!.sec - 100)).toBeLessThan(2);
  });
});

describe("a countdown and a stopwatch", () => {
  it("the break turned below a minute is off: the work length runs once, says that the time is up, and waits", () => {
    open();
    tap("Break length");
    key("ArrowLeft", 4);
    expect(screen.getByRole("button", { name: "Break length" }).textContent).toBe("1 min");
    key("ArrowLeft");
    expect(screen.getByRole("button", { name: "Break length" }).textContent).toBe("Off");
    expect(screen.queryAllByRole("button", { pressed: true })).toEqual([]);
    tap("Start");
    expect(shown().slice(0, 3)).toEqual(["running", "work", 1500]);
    wait(1500_000);
    expect(moment("summary")!.textContent).toContain("Time's up");
    expect(moment("summary")!.textContent).toContain("25 min");
    // Nobody may be looking when it ends, so it stays until it is put away.
    wait(600_000);
    expect(moment("summary")).not.toBeNull();
    press();
    expect(moment("summary")).toBeNull();
    // It is a countdown still, the next time and after the page loads again, and counts as no work.
    expect(screen.getByRole("button", { name: "Break length" }).textContent).toBe("Off");
    expect(localStorage.getItem("sidething.focus")).toBeNull();
    cleanup();
    open();
    expect(screen.getByRole("button", { name: "Break length" }).textContent).toBe("Off");
    tap("Break length");
    key("ArrowRight");
    expect(screen.getByRole("button", { name: "Break length" }).textContent).toBe("1 min");
  });

  it("work turned below five minutes is a stopwatch: it counts up, and Stop says what it counted", () => {
    open();
    tap("Work length");
    key("ArrowLeft", 4);
    expect(screen.getByRole("button", { name: "Work length" }).textContent).toBe("5 min");
    key("ArrowLeft");
    expect(screen.getByRole("button", { name: "Work length" }).textContent).toBe("No limit");
    expect(screen.getByRole("button", { name: "Break length" }).textContent).toBe("–");
    tap("Start");
    expect(shown().slice(0, 3)).toEqual(["running", "work", 0]);
    // Not so long that the screen goes to sleep, where the first touch only wakes it.
    wait(100_000);
    expect(shown()[2]).toBe(100);
    tap("Stop");
    wait(100);
    expect(moment("stop")).toBeNull();
    expect(moment("summary")!.textContent).toContain("Stopped");
    expect(moment("summary")!.textContent).toContain("1:40");
    wait(600_000);
    expect(moment("summary")).not.toBeNull();
  });

  it("a stopwatch that runs goes on after the page loads again", () => {
    open();
    tap("Work length");
    key("ArrowLeft", 5);
    tap("Start");
    wait(100_000);
    cleanup();
    act(() => vi.advanceTimersByTime(60_000));
    open();
    expect(shown().slice(0, 2)).toEqual(["running", "work"]);
    expect(Math.abs((shown()[2] as number) - 160)).toBeLessThanOrEqual(1);
  });
});

describe("a page that loads again", () => {
  it("goes on with the session that ran, as if it had never been away", () => {
    open();
    press();
    wait(100_000);
    const before = shown();
    expect(before.slice(0, 2)).toEqual(["running", "work"]);
    cleanup();
    // A minute with no page at all.
    act(() => vi.advanceTimersByTime(60_000));
    open();
    const after = shown();
    expect(after.slice(0, 2)).toEqual(["running", "work"]);
    // Up to 15 seconds were not saved, and they passed all the same.
    expect((before[2] as number) - (after[2] as number)).toBeGreaterThanOrEqual(59);
    expect((before[2] as number) - (after[2] as number)).toBeLessThanOrEqual(61);
  });

  it("keeps a pause as it was", () => {
    open();
    press();
    wait(30_000);
    press();
    const before = shown();
    expect(before[0]).toBe("paused");
    cleanup();
    act(() => vi.advanceTimersByTime(3_600_000));
    open();
    expect(shown().slice(0, 3)).toEqual(before.slice(0, 3));
  });

  it("is paused where it was when nobody can tell how long it was away", () => {
    open();
    press();
    wait(30_000);
    const before = shown();
    cleanup();
    // The device was switched off: its clock begins again, before the moment the session was saved at.
    vi.setSystemTime(Date.now() - 86_400_000);
    open();
    const after = shown();
    expect(after[0]).toBe("paused");
    expect(Math.abs((after[2] as number) - (before[2] as number))).toBeLessThanOrEqual(15);
  });

  it("starts without a session when the last one was stopped, and does not keep one the address asked for", () => {
    open();
    press();
    wait(5000);
    tap("Stop");
    cleanup();
    open();
    expect(shown()[0]).toBe("setup");
    cleanup();
    open("pomo=work");
    wait(20_000);
    expect(localStorage.getItem("sidething.session")).toBeNull();
  });

  it("counts the time it was away as work, once", () => {
    open();
    press();
    wait(120_000);
    cleanup();
    act(() => vi.advanceTimersByTime(180_000));
    open();
    wait(1000);
    tap("Stop");
    wait(500);
    press();
    const days = Object.values((JSON.parse(localStorage.getItem("sidething.focus")!) as { days: Record<string, { sec: number }> }).days);
    expect(Math.round(days[0]!.sec / 10) * 10).toBe(300);
  });
});

describe("a changeover", () => {
  /** Opens a page where work has just run out, and waits this long after that. */
  const turn = (ms: number, on = "pomodoro", query = "") => {
    open(`left=1&${query}`, on);
    wait(1200);
    expect(moment("turn")).not.toBeNull();
    wait(ms);
  };

  it("begins the break by itself and says so for a few seconds, while the timer counts behind it", () => {
    turn(0);
    expect(moment("turn")!.textContent).toContain("Break time");
    expect(moment("turn")!.textContent).toContain("10:00 left");
    wait(3000);
    expect(moment("turn")!.textContent).toContain("9:57 left");
    wait(3000);
    expect(moment("turn")).toBeNull();
    expect(shown()).toEqual(["running", "break", 594, null, null]);
  });

  it("goes round and round with nobody there", () => {
    open("pomo=work&work=5&break=1&idle=99999");
    // An hour.
    const seen = new Set<string>();
    for (let i = 0; i < 3600; i += 5) {
      wait(5000);
      seen.add(document.body.textContent!.match(/Round \d+, Next: \w+/)?.[0] ?? "covered");
    }
    expect(seen.has("Round 9, Next: Work")).toBe(true);
    expect(seen.has("Round 10, Next: Break")).toBe(true);
  });

  it.each<[string, () => void]>([
    ["a dial press", () => key("Enter")],
    ["a tap", () => tapOn(moment("turn")!)],
    ["Back", () => key("Escape")],
  ])("%s closes only the notice, but not in the moment it comes up", (_what, act) => {
    turn(300);
    act();
    expect(moment("turn")).not.toBeNull();
    wait(700);
    act();
    expect(moment("turn")).toBeNull();
    expect(shown().slice(0, 2)).toEqual(["running", "break"]);
    // The second half of a double press does nothing either.
    key("Enter");
    expect(shown()[0]).toBe("running");
  });

  it("a press that began before it does nothing, however late the dial comes up", () => {
    open("left=1");
    wait(700);
    fireEvent.keyDown(window, { key: "Enter" });
    wait(500);
    fireEvent.keyUp(window, { key: "Enter" });
    expect(moment("turn")).not.toBeNull();
    wait(6000);
    expect(shown()[0]).toBe("running");
  });

  it("a double tap on it presses nothing behind it", () => {
    turn(1000);
    tapOn(moment("turn")!);
    wait(150);
    tap("Pause");
    expect(shown()[0]).toBe("running");
    wait(500);
    tap("Pause");
    expect(shown()[0]).toBe("paused");
  });

  it("is in nobody's way: a top button goes to its screen, a held one peeks, and the settings button opens Settings", () => {
    turn(300, "now");
    key("3");
    expect([moment("turn"), stageScreen()]).toEqual([null, "stats"]);
    cleanup();
    turn(300, "now");
    fireEvent.keyDown(window, { key: "3" });
    wait(400);
    expect(moment("turn")).toBeNull();
    expect(screen.queryByRole("status", { name: /^Peek at/ })).not.toBeNull();
    fireEvent.keyUp(window, { key: "3" });
    cleanup();
    turn(300, "now");
    key("m");
    expect(moment("turn")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeNull();
  });

  it.each([0, 300, 700, 1000])("a top button goes to its screen and takes the notice with it, %i ms after it came, also to the screen that is there already", (ms) => {
    for (const on of ["now", "pomodoro"]) {
      for (const [button, there] of [["1", "now"], ["2", "pomodoro"], ["4", "deck"]] as const) {
        turn(ms, on);
        key(button);
        expect([moment("turn"), stageScreen()]).toEqual([null, there]);
        // It is gone for good, and the break runs on.
        wait(1500);
        expect(moment("turn")).toBeNull();
        key("2");
        expect(shown().slice(0, 2)).toEqual(["running", "break"]);
        cleanup();
      }
    }
  });

  it("shows over Settings, takes the press, and leaves Settings as it was", () => {
    open("left=1&settings=1&mode=dark", "now");
    wait(1200);
    wait(1000);
    expect(moment("turn")).not.toBeNull();
    key("Enter");
    expect(moment("turn")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeNull();
    expect(document.querySelector("[data-stage]")!.getAttribute("data-mode")).toBe("dark");
  });

  it("a turn changes the volume, which shows above it", () => {
    turn(300);
    key("ArrowRight");
    expect(document.querySelector("[data-volume]")!.closest(".z-\\[33\\]")).not.toBeNull();
    expect(moment("turn")!.className).toContain("z-[32]");
  });
});

describe("during a session", () => {
  it("the dial goes through Pause, Skip and Stop, and with nothing highlighted a press pauses", () => {
    open("pomo=work");
    press();
    expect(shown().slice(0, 2)).toEqual(["paused", "work"]);
    press();
    expect(shown()[0]).toBe("running");
    key("ArrowRight");
    expect(shown()[3]).toBe(0);
    key("ArrowRight");
    press();
    expect(shown()).toEqual(["running", "break", 600, 1, null]);
    // The person skipped, so nothing has to tell them.
    expect(moment("turn")).toBeNull();
  });

  it("a double press on Skip skips once, and Back within five seconds undoes it", () => {
    open("pomo=work&focus=1");
    key("Enter");
    wait(150);
    key("Enter");
    expect(shown().slice(0, 3)).toEqual(["running", "break", 600]);
    wait(3000);
    key("Escape");
    // Exactly what was left when it was skipped, and running again.
    expect(shown()).toEqual(["running", "work", 2262, null, null]);
    tap("Skip");
    wait(5000);
    key("Escape");
    expect(shown().slice(0, 2)).toEqual(["running", "break"]);
  });

  it("undo=skip keeps the hint up for a picture, during a session only, and undoes nothing", () => {
    const hint = () => screen.getByTestId("undo").textContent;
    open("pomo=paused&phase=break&undo=skip");
    expect([hint(), ...shown().slice(0, 2)]).toEqual(["skip", "paused", "break"]);
    wait(10_000);
    key("Escape");
    expect([hint(), ...shown().slice(0, 2)]).toEqual(["skip", "paused", "break"]);
    cleanup();
    open("pomo=setup&undo=skip");
    expect(hint()).toBe("undefined");
  });

  it("Stop asks first, the timer goes on, and keeping going changes nothing", () => {
    open("pomo=work&focus=2");
    press();
    expect(moment("stop")!.textContent).toContain("Stop the session?");
    wait(5000);
    expect(shown().slice(0, 3)).toEqual(["running", "work", 2257]);
    for (const no of [() => { key("ArrowRight"); press(); }, () => key("Escape"), () => tap("Keep going"), () => tapOn(moment("stop")!), () => wait(15_000), () => key("1")]) {
      if (!moment("stop")) tap("Stop");
      wait(500);
      expect(moment("stop")).not.toBeNull();
      no();
      expect(moment("stop")).toBeNull();
      if (stageScreen() !== "pomodoro") key("2");
      wait(500);
      expect(shown().slice(0, 2)).toEqual(["running", "work"]);
    }
  });

  it("a second press confirms, the summary shows for a few seconds, and the lengths are back", () => {
    open("pomo=work&round=3&focus=2");
    press();
    press();
    expect(moment("stop")).toBeNull();
    expect(moment("summary")!.textContent).toContain("2 rounds · 1 h 52 min focused");
    wait(7000);
    expect(moment("summary")).toBeNull();
    expect(shown()).toEqual(["setup", "work", 3000, 2, null]);
  });

  it("a press or a tap closes the summary and starts nothing, and a double press on Stop stops nothing", () => {
    for (const close of [press, () => tapOn(moment("summary")!), () => key("Escape")]) {
      open("pomo=work&focus=2");
      key("Enter");
      wait(150);
      key("Enter");
      expect(moment("stop")).not.toBeNull();
      wait(500);
      const answers = screen.getAllByRole("button", { name: "Stop" });
      tapOn(answers.at(-1)!);
      expect(moment("summary")).not.toBeNull();
      wait(500);
      close();
      expect(moment("summary")).toBeNull();
      expect(shown()[0]).toBe("setup");
      cleanup();
    }
  });

  it("stops without a word in the first minute", () => {
    open();
    press();
    wait(20_000);
    tap("Stop");
    expect([moment("stop"), moment("summary"), shown()[0]]).toEqual([null, null, "setup"]);
  });

  it("leaving the summary by a top button shows that screen", () => {
    open("pomo=summary");
    // Not a frozen page, so the summary goes by itself. The person is quicker.
    key("3");
    expect([moment("summary"), stageScreen()]).toEqual([null, "stats"]);
  });
});

describe("with the PC off", () => {
  it("everything is the same", () => {
    open("pc=off&idle=99999");
    key("ArrowLeft", 2);
    press();
    key("ArrowLeft", 4);
    press();
    press();
    key("ArrowLeft", 4);
    press();
    press();
    expect(shown().slice(0, 3)).toEqual(["running", "work", 300]);
    // In two parts: the page is drawn again only between them.
    wait(298_000);
    wait(2000);
    expect(moment("turn")!.textContent).toContain("Break time");
    wait(6000);
    expect(shown().slice(0, 2)).toEqual(["running", "break"]);
    key("ArrowLeft");
    press();
    press();
    expect(moment("summary")!.textContent).toContain("1 round · 5 min focused");
  });

  it("a press on any screen starts and pauses it", () => {
    open("pc=off", "now");
    expect(document.body.textContent).toContain("Press the dial to start the timer");
    press();
    expect(document.body.textContent).toContain("Press the dial to pause the timer");
  });
});

it("a short press on a tile that needs a hold is told to the screen for a second", () => {
  open("focus=7", "deck");
  const said = () => screen.getByTestId("deck").textContent;
  expect(said()).toBe("false");
  key("Enter");
  expect(said()).toBe("true");
  wait(1000);
  expect(said()).toBe("false");
});
