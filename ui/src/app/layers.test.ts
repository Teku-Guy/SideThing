import { describe, expect, it } from "vitest";
import { frontOf, layersOf, type Layers, type LayersInput } from "./layers";

const calm: LayersInput = {
  moment: null, pcOn: true, buddies: true, settingsOpen: false, homeWanted: false, notice: null, peeking: false,
  idle: false, screen: "now", link: "ok", frozen: false, hasTrack: true, tileCount: 8, timerRunning: false, scrubbing: false,
  volumeTurned: false, holding: false,
};
const bare: Layers = {
  body: "screen", home: null, glance: false, turn: false, stop: false, summary: false, hold: false, peek: false, volume: false,
  frame: false, buddy: true, buddyUnder: undefined,
};

describe("layersOf", () => {
  it.each<[string, Partial<LayersInput>, Partial<Layers>]>([
    ["nothing", {}, {}],
    ["Settings", { settingsOpen: true }, { body: null, buddy: false }],
    ["Settings over all the rest", { settingsOpen: true, homeWanted: true, holding: true, peeking: true, volumeTurned: true, idle: true, timerRunning: true }, { body: null, buddy: false }],
    ["a changeover over Settings", { settingsOpen: true, notice: "turn" }, { body: null, turn: true, buddy: false }],
    ["the home", { homeWanted: true }, { body: null, home: "room", buddy: false }],
    ["the home with Buddies off", { homeWanted: true, buddies: false }, { buddy: false }],
    ["the home, where the volume is said", { homeWanted: true, volumeTurned: true }, { body: null, home: "room", buddy: false }],
    ["a changeover", { notice: "turn" }, { body: null, turn: true, buddy: false }],
    ["a changeover over the home, which is still there under it", { notice: "turn", homeWanted: true }, { body: null, home: "room", turn: true, buddy: false }],
    ["a changeover on the always-on display, which says it itself", { notice: "turn", idle: true, buddies: false }, { body: null, glance: true, buddy: false }],
    ["a changeover with the volume", { notice: "turn", volumeTurned: true }, { body: null, turn: true, volume: true, buddy: false }],
    ["a changeover, with no peek behind it", { notice: "turn", peeking: true }, { body: null, turn: true, buddy: false }],
    ["the Stop question, a card that never sleeps", { notice: "stop", idle: true, screen: "pomodoro" }, { stop: true }],
    ["the summary, which never sleeps and closes the home", { notice: "summary", idle: true, homeWanted: true }, { body: null, summary: true, buddy: false }],
    ["a hold", { screen: "deck", holding: true }, { hold: true, buddyUnder: "hold" }],
    ["a peek", { peeking: true }, { peek: true }],
    ["a peek, which the volume does not hide", { peeking: true, volumeTurned: true }, { peek: true }],
    ["the volume", { volumeTurned: true }, { volume: true, buddyUnder: "volume" }],
    ["the volume while scrubbing", { volumeTurned: true, scrubbing: true }, {}],
    ["the volume, kept", { moment: "vol", scrubbing: true }, { volume: true, buddyUnder: "volume" }],
    ["always-on with Buddies on", { idle: true }, { body: null, home: "dimmed", buddy: false }],
    ["always-on with Buddies off", { idle: true, buddies: false }, { body: null, glance: true, buddy: false }],
    ["moment=glance", { moment: "glance" }, { body: null, glance: true }],
    ["moment=aod", { moment: "aod", buddies: false }, { body: null, home: "dimmed", buddy: false }],
    ["the PC off", { pcOn: false }, { body: "pcOff", buddy: false }],
    ["the PC off on the timer", { pcOn: false, screen: "pomodoro" }, { buddy: false }],
    ["moment=off on the timer", { pcOn: false, screen: "pomodoro", moment: "off" }, { body: "pcOff", buddy: false }],
    ["the PC off comes before nothing playing", { pcOn: false, hasTrack: false }, { body: "pcOff", buddy: false }],
    ["no result from the PC yet", { pcOn: false, link: "connecting" }, { body: "connecting", buddy: false }],
    ["no result from the PC yet, with the buddy still saying goodbye", { pcOn: false, link: "connecting", leaving: true }, { body: "connecting", buddy: false }],
    ["no result from the PC yet, on the timer", { pcOn: false, link: "connecting", screen: "pomodoro" }, { buddy: false }],
    ["a PC that needs a person", { pcOn: false, link: "attention" }, { body: "pcOff", buddy: false }],
    ["nothing playing", { hasTrack: false }, { body: "empty", buddy: false }],
    ["nothing playing, on another screen", { hasTrack: false, screen: "stats" }, {}],
    ["no tiles", { tileCount: 0, screen: "deck" }, { body: "empty", buddy: false }],
    ["a running phase", { timerRunning: true }, { frame: true }],
    ["a running phase on its own screen", { timerRunning: true, screen: "pomodoro" }, {}],
    ["a running phase on a frozen page", { timerRunning: true, frozen: true }, {}],
    ["moment=frame", { moment: "frame", frozen: true }, { frame: true }],
    ["a running phase under Settings", { timerRunning: true, settingsOpen: true }, { body: null, buddy: false }],
    ["a running phase under the home", { timerRunning: true, homeWanted: true }, { body: null, home: "room", buddy: false }],
    ["a running phase under the dimmed home", { timerRunning: true, idle: true }, { body: null, home: "dimmed", buddy: false }],
    ["a running phase under the plain always-on display", { timerRunning: true, idle: true, buddies: false }, { body: null, glance: true, buddy: false }],
    ["a phase that runs under its own changeover", { timerRunning: true, notice: "turn" }, { body: null, turn: true, buddy: false }],
    ["a running phase under a hold, which does not hide it", { screen: "deck", timerRunning: true, holding: true }, { hold: true, frame: true, buddyUnder: "hold" }],
  ])("%s", (_what, input, up) => {
    expect(layersOf({ ...calm, ...input })).toEqual({ ...bare, ...up });
  });
});

describe("frontOf", () => {
  it.each<[string, Partial<LayersInput>, boolean]>([
    ["nothing", {}, false],
    ["Settings", { settingsOpen: true }, true],
    ["the home", { homeWanted: true }, true],
    ["a peek", { peeking: true }, true],
    ["a changeover, which has its own rules", { notice: "turn" }, false],
  ])("%s covers the screen: %s", (_what, input, covered) => {
    expect(frontOf({ ...calm, ...input }).covered).toBe(covered);
  });
});
