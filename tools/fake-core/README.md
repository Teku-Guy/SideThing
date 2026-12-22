# tools/fake-core

A stand-in for the device core, for UI work on a PC. It serves `device/ui` and plays the frames in
[`protocol/fixtures/valid`](../../protocol/fixtures/valid) over the UI WebSocket, so a screen can be built and
screenshotted at 800x480 with no Car Thing, no core and no agent.

## Run

From the repo root, with Node 22 or newer:

```
node tools/fake-core/server.js
```

Then open `http://localhost:8765/?state=normal` in a browser window sized 800x480. `--port <n>` changes the port and
`--state <name>` the state a page gets when its URL names none. It listens on loopback only.

## States

| State | What the UI gets |
| --- | --- |
| `normal` | Agent connected and everything has data: full deck, running Pomodoro, playing media, two GPUs, one engine up and one down. |
| `empty` | Agent connected, as little data as the protocol allows: one tile, idle Pomodoro, nothing playing, no GPUs, engine down. |
| `offline` | Agent offline: only the deck and the Pomodoro, which the core owns. An action fails and a media command gets an `error`. |
| `core-offline` | The WebSocket is refused, so the UI shows its own retry state. |

Pick one in any of these ways:

- **Query parameter:** `/?state=empty`. It lasts for that browser until a page is loaded without it. Use this for
  screenshots: each Playwright context keeps its own state.
- **Keys** in the terminal that runs the server: `1` normal, `2` empty, `3` offline, `4` core-offline. They switch every
  open page at once. `d` sends a dial turn, `s` a settings press, `q` quits.
- **URL**, for scripts: `/_fake/state?set=offline` switches like a key. `/_fake/send?fixture=<name>` sends any file
  from `protocol/fixtures/valid` (name without `.json`) to every open page, for example `input-event-dial-turn`.

## What it answers

- `hello`: sends the state's frames. Stats, engine, media and Pomodoro frames then repeat as a live core's would, with
  the timer and the media position moving.
- `pomodoro.command`: a small stand-in timer answers with `pomodoro.state`. It is not the real timer's rules.
- `media.command`: `play_pause` flips `playing`; every command is answered with `media.state`.
- `action.run`: `action.result` with the same `action_id`, and `re` set to the request's `id`.
- A frame that is not a v0 envelope: `error`. Any other type is ignored.

## Owns

- Which fixtures make up each state: the `STATES` table at the top of `server.js`.

## Must not

- Invent a frame. Every frame it sends is a fixture with a new `id` and `ts`. Where no fixture has the value a state
  needs (an idle Pomodoro), the table overrides one payload field of a fixture, and the test checks the field exists.
  When `PROTOCOL.md` gains a message, add its fixture to `protocol/fixtures/valid` first, then name it in `STATES`.
- Take a dependency. It uses Node built-ins only, with its own small WebSocket server, so there is no install step.
- Change `device/ui`, or be shipped to the device.

## Not decided yet

`PROTOCOL.md` has no message that tells the UI the agent is offline, so `offline` can only stay silent about agent
data. If the protocol gains such a message, add its fixture to the `offline` state.

## How to test

```
node --check tools/fake-core/server.js
node --test tools/fake-core/server.test.js
```

The test starts the server on a free port and checks each state, each reply and the switches through HTTP and the
WebSocket.
