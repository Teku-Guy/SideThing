import { describe, expect, it } from "vitest";
import { frontOf, layersOf, type Layers, type LayersInput } from "./layers";

const calm: LayersInput = {
  moment: null, pcOn: true, buddies: true, settingsOpen: false, homeWanted: false, blockEnded: false, peeking: false,
  idle: false, screen: "now", link: "ok", frozen: false, hasTrack: true, tileCount: 8, timerRunning: false, scrubbing: false,
  volumeTurned: false, holding: false,
};
const bare: Layers = {
  body: "screen", home: null, glance: false, blockDone: false, hold: false, peek: false, volume: false,
  frame: false, buddy: true, buddyUnder: undefined,
};

describe("layersOf", () => {
  it.each<[string, Partial<LayersInput>, Partial<Layers>]>([
    ["nothing", {}, {}],
    ["Settings", { settingsOpen: true }, { body: null, buddy: false }],
    ["Settings over all the rest", { settingsOpen: true, homeWanted: true, holding: true, peeking: true, volumeTurned: true, idle: true, timerRunning: true }, { body: null, buddy: false }],
    ["a block done over Settings", { settingsOpen: true, blockEnded: true }, { body: null, blockDone: true, buddy: false }],
    ["the home", { homeWanted: true }, { body: null, home: "room", buddy: false }],
    ["the home with Buddies off", { homeWanted: true, buddies: false }, { buddy: false }],
    ["the home, where the volume is said", { homeWanted: true, volumeTurned: true }, { body: null, home: "room", buddy: false }],
    ["a block done", { blockEnded: true }, { body: null, blockDone: true, buddy: false }],
    ["a block done over the home, and never asleep", { blockEnded: true, homeWanted: true, idle: true }, { body: null, blockDone: true, buddy: false }],
    ["a block done with the volume", { blockEnded: true, volumeTurned: true }, { body: null, blockDone: true, volume: true, buddy: false }],
    ["a block done, with no peek behind it", { blockEnded: true, peeking: true }, { body: null, blockDone: true, buddy: false }],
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
    ["a running block", { timerRunning: true }, { frame: true }],
    ["a running block on its own screen", { timerRunning: true, screen: "pomodoro" }, {}],
    ["a running block on a frozen page", { timerRunning: true, frozen: true }, {}],
    ["moment=frame", { moment: "frame", frozen: true }, { frame: true }],
    ["a running block under Settings", { timerRunning: true, settingsOpen: true }, { body: null, buddy: false }],
    ["a running block under the home", { timerRunning: true, homeWanted: true }, { body: null, home: "room", buddy: false }],
    ["a running block under the dimmed home", { timerRunning: true, idle: true }, { body: null, home: "dimmed", buddy: false }],
    ["a running block under the plain always-on display", { timerRunning: true, idle: true, buddies: false }, { body: null, glance: true, buddy: false }],
    ["a block that goes on under the block-done screen", { timerRunning: true, blockEnded: true }, { body: null, blockDone: true, buddy: false }],
    ["a running block under a hold, which does not hide it", { screen: "deck", timerRunning: true, holding: true }, { hold: true, frame: true, buddyUnder: "hold" }],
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
