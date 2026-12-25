import { expect, test } from "vitest";
import { AWAY_MAX_MS, DAYS_KEPT, dayOf, NOTHING_KEPT, readTally, restoredSession, sessionMark, sessionText, tallyOn, tallyText, worked } from "./kept";
import { setupTimer, startTimer, passTime, toggleTimer } from "./timer";

const running = passTime(startTimer(setupTimer({ workMin: 25, breakMin: 5 })), 600);

test("only a session is kept", () => {
  expect(sessionText(setupTimer({ workMin: 25, breakMin: 5 }), 1)).toBeNull();
  expect(sessionText(running, 1000)).toContain('"leftSec":900');
});

test("the mark changes with a pause and every fifteen seconds of running", () => {
  expect(sessionMark(running)).toBe(sessionMark(passTime(running, 14)));
  expect(sessionMark(running)).not.toBe(sessionMark(passTime(running, 15)));
  expect(sessionMark(running)).not.toBe(sessionMark(toggleTimer(running)));
  expect(sessionMark(setupTimer(running))).toBe("");
});

test("a session that ran goes on by the time that passed, through its phases", () => {
  const saved = sessionText(running, 5000);
  expect(restoredSession(saved, 65_000)?.timer).toMatchObject({ state: "running", phase: "work", leftSec: 840, focusedSec: 660 });
  const later = restoredSession(saved, 5000 + 16 * 60_000)!;
  expect(later.timer).toMatchObject({ state: "running", phase: "break", leftSec: 240, roundsDone: 1 });
  expect(later.was).toEqual({ focusedSec: 600, roundsDone: 0 });
});

test("a pause stays a pause however long it was", () => {
  const saved = sessionText(toggleTimer(running), 5000);
  expect(restoredSession(saved, 5000 + 10 * AWAY_MAX_MS)?.timer).toMatchObject({ state: "paused", leftSec: 900 });
});

test("when the time away cannot be told the session is paused where it was", () => {
  const saved = sessionText(running, 5000);
  expect(restoredSession(saved, 4000)?.timer).toMatchObject({ state: "paused", leftSec: 900 });
  expect(restoredSession(saved, 5000 + AWAY_MAX_MS + 1)?.timer).toMatchObject({ state: "paused", leftSec: 900 });
});

test("what cannot be read is no session", () => {
  for (const bad of [null, "", "{", "[]", '{"timer":{}}', '{"at":1,"timer":{"state":"setup"}}', sessionText(running, 1)!.replace('"leftSec":900', '"leftSec":"x"'), sessionText(running, 1)!.replace('"work"', '"nap"')]) {
    expect(restoredSession(bad, 2)).toBeNull();
  }
});

test("a day is counted in the PC's own zone", () => {
  // 07:30 UTC is still the day before, eight hours west.
  const utc = Date.UTC(2026, 11, 25, 7, 30);
  expect(dayOf({ epochMs: utc, utcOffsetMin: 0 })! - dayOf({ epochMs: utc, utcOffsetMin: -480 })!).toBe(1);
  expect(dayOf(undefined)).toBeUndefined();
});

test("work is added to its day, and today and the seven days are shown", () => {
  let kept = worked(NOTHING_KEPT, 100, 1, 1500);
  kept = worked(kept, 100, 0, 330);
  kept = worked(kept, 103, 2, 3000);
  expect(tallyOn(kept, 103)).toEqual({ todayMin: 50, todayRounds: 2, weekMin: 80, weekRounds: 3 });
  expect(tallyOn(kept, 106)).toEqual({ todayMin: 0, todayRounds: 0, weekMin: 80, weekRounds: 3 });
  expect(tallyOn(kept, 107)).toEqual({ todayMin: 0, todayRounds: 0, weekMin: 50, weekRounds: 2 });
  expect(tallyOn(kept, 110)).toBeUndefined();
  expect(tallyOn(NOTHING_KEPT, 100)).toBeUndefined();
});

test("work done while nobody knew the day counts for today and goes to the day that is known next", () => {
  const waiting = worked(NOTHING_KEPT, undefined, 1, 1500);
  expect(tallyOn(waiting, undefined)).toEqual({ todayMin: 25, todayRounds: 1, weekMin: 25, weekRounds: 1 });
  expect(tallyOn(waiting, 200)).toEqual({ todayMin: 25, todayRounds: 1, weekMin: 25, weekRounds: 1 });
  const known = worked(waiting, 200, 0, 0);
  expect(known).toEqual({ days: { 200: { rounds: 1, sec: 1500 } }, pending: { rounds: 0, sec: 0 } });
  expect(worked(known, 200, 0, 0)).toBe(known);
});

test("old days go, and so does a day after today, which a wrong clock left behind", () => {
  let kept = worked(NOTHING_KEPT, 100, 1, 60);
  kept = worked(kept, 300, 1, 60);
  kept = worked(kept, 100 + DAYS_KEPT, 1, 60);
  expect(Object.keys(kept.days)).toEqual([String(100 + DAYS_KEPT)]);
});

test("the tally survives being saved, and odd text is nothing", () => {
  const kept = worked(worked(NOTHING_KEPT, 100, 1, 1500), undefined, 0, 90);
  expect(readTally(tallyText(kept))).toEqual(kept);
  for (const bad of [null, "", "{", "7", '{"days":{"x":{"rounds":1}},"pending":"y"}']) expect(readTally(bad)).toEqual(NOTHING_KEPT);
  expect(readTally('{"days":{"5":{"rounds":-1,"sec":"a"}}}').days[5]).toEqual({ rounds: 0, sec: 0 });
});
