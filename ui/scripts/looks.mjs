// How the UI's names map onto the prototype's (reference/prototype.html).
export const PROTO_LOOK = { "green-room": "D", mono: "M", vinyl: "F", bento: "H", canvas: "G", aurora: "B", "car-mode": "E", liquid: "L" };
export const PROTO_SCREEN = { now: "now", pomodoro: "pomo", stats: "stats", deck: "deck" };
export const MODES = ["dark", "light"];

// The moments between the screens, by the prototype's name for each, and the screen each one
// is shown over in the prototype. `off` is the PC-off screen, which replaces the screen. Compare one with: node scripts/compare.mjs <look> moment-vol
export const MOMENT_SCREEN = { vol: "now", hold: "deck", done: "pomodoro", peek: "now", frame: "stats", alert: "pomodoro", glance: "pomodoro", off: "pomodoro" };
