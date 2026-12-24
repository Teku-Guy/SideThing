import { describe, expect, it } from "vitest";
import { frontOf, layersOf, type Layers, type LayersInput } from "./layers";

const calm: LayersInput = {
  moment: null, pcOn: true, buddies: true, settingsOpen: false, homeWanted: false, blockEnded: false, peeking: false,
  idle: false, screen: "now", frozen: false, hasTrack: true, tileCount: 8, timerRunning: false, scrubbing: false,
  volumeTurned: false, holding: false,
};
const bare: Layers = {
  body: "screen", settings: false, home: null, glance: false, blockDone: false, hold: false, peek: false, volume: false,
  frame: false, buddy: true, buddyUnder: undefined,
};

describe("layersOf", () => {
  it.each<[string, Partial<LayersInput>, Partial<Layers>]>([
    ["nothing", {}, {}],
    ["Settings", { settingsOpen: true }, { settings: true, buddy: false }],
    ["Settings over all the rest", { settingsOpen: true, homeWanted: true, blockEnded: true, holding: true, peeking: true, volumeTurned: true, idle: true, timerRunning: true }, { settings: true, buddy: false }],
    ["the home", { homeWanted: true }, { home: "room", buddy: false }],
    ["the home with Buddies off", { homeWanted: true, buddies: false }, { buddy: false }],
    ["the home, where the volume is said", { homeWanted: true, volumeTurned: true }, { home: "room", buddy: false }],
    ["a block done", { blockEnded: true }, { blockDone: true, buddy: false }],
    ["a block done over the home, and never asleep", { blockEnded: true, homeWanted: true, idle: true }, { blockDone: true, buddy: false }],
    ["a block done with the volume", { blockEnded: true, volumeTurned: true }, { blockDone: true, volume: true, buddy: false }],
    ["a hold", { screen: "deck", holding: true }, { hold: true, buddyUnder: "hold" }],
    ["a peek", { peeking: true }, { peek: true }],
    ["the volume", { volumeTurned: true }, { volume: true, buddyUnder: "volume" }],
    ["the volume while scrubbing", { volumeTurned: true, scrubbing: true }, {}],
    ["the volume, kept", { moment: "vol", scrubbing: true }, { volume: true, buddyUnder: "volume" }],
    ["always-on with Buddies on", { idle: true }, { home: "dimmed", buddy: false }],
    ["always-on with Buddies off", { idle: true, buddies: false }, { glance: true, buddy: false }],
    ["moment=glance", { moment: "glance" }, { glance: true }],
    ["moment=aod", { moment: "aod", buddies: false }, { home: "dimmed", buddy: false }],
    ["the PC off", { pcOn: false }, { body: "pcOff", buddy: false }],
    ["the PC off on the timer", { pcOn: false, screen: "pomodoro" }, { buddy: false }],
    ["moment=off on the timer", { pcOn: false, screen: "pomodoro", moment: "off" }, { body: "pcOff", buddy: false }],
    ["the PC off comes before nothing playing", { pcOn: false, hasTrack: false }, { body: "pcOff", buddy: false }],
    ["nothing playing", { hasTrack: false }, { body: "empty", buddy: false }],
    ["nothing playing, on another screen", { hasTrack: false, screen: "stats" }, {}],
    ["no tiles", { tileCount: 0, screen: "deck" }, { body: "empty", buddy: false }],
    ["a running block", { timerRunning: true }, { frame: true }],
    ["a running block on its own screen", { timerRunning: true, screen: "pomodoro" }, {}],
    ["a running block on a frozen page", { timerRunning: true, frozen: true }, {}],
    ["moment=frame", { moment: "frame", frozen: true }, { frame: true }],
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
    ["a block that ended, which has its own rules", { blockEnded: true }, false],
  ])("%s covers the screen: %s", (_what, input, covered) => {
    expect(frontOf({ ...calm, ...input }).covered).toBe(covered);
  });
});
