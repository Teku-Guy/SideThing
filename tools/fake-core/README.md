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
`--state <name>` the state it starts in. It listens on loopback only. On `/ws` and `/_fake/*` it refuses a request
whose `Origin` is not this machine or whose `Sec-Fetch-Site` is `cross-site`, which is how browsers mark requests from
other sites. A request with neither header is let through, so it is not a defence against other programs on the PC.

## States

| State | What the UI gets |
| --- | --- |
| `normal` | Agent connected (`agent.link` `online`) and everything has data: full deck, running Pomodoro, playing media, two rigs (one with two GPUs), one engine up and one down, and the time of day (`time.now`, this machine's clock and zone). |
| `block-done` | As `normal` with one rig, but a block has just ended: `block_done` is set until the UI sends an `input.event` or a `pomodoro.command`. No terminal key; use the URL or the query parameter. |
| `empty` | Agent connected, as little data as the fixtures allow: one tile, idle Pomodoro, a paused track with no length, no GPUs, engine down. |
| `offline` | Agent offline (`agent.link` `offline`): only the deck and the Pomodoro, which the core owns. No frame from an agent is sent, and `action.run` and `media.command` get no reply. |
| `connecting` | As `offline`, with `agent.link` `connecting`. It stays like that. |
| `pairing` | As `offline`, but the agent offers to pair, so the UI shows its prompt. A yes gives `connecting` and half a second later `online` with data. A no gives `not_paired`. |
| `pairing-replaces` | As `pairing`, with `replaces`: the device already has a pairing for this PC. |
| `pairing-not-loopback` | As `pairing`, but a yes is ignored, as by a core that does not listen on loopback. |
| `not-paired`, `paired-elsewhere`, `agent-unavailable`, `pairing-failed`, `device-storage` | As `offline`, with `agent.link` `attention` and that reason. |
| `core-offline` | The WebSocket is refused, so the UI shows its own retry state. |

Pick one in any of these ways. One rule covers them all: **the most recent switch wins.**

- **Keys** in the terminal that runs the server: `1` normal, `2` empty, `3` offline, `4` core-offline. They switch every
  open page at once, and every page that connects afterwards. `d` sends a dial turn, `s` a settings press, `q` quits.
- **URL**, for scripts: `/_fake/state?set=offline` switches exactly like a key. `/_fake/send?fixture=<name>` sends any
  file from `protocol/fixtures/valid` (name without `.json`) to every open page, for example `input-event-dial-turn`.
  An `agent-link-*` fixture also becomes the state of that link, so `agent-link-pairing` asks at any moment.
  A `pomodoro-state-*` fixture also becomes the timer's state, so `pomodoro-state-block-done` ends a block at any moment.
- **Query parameter:** `/?state=empty` picks a state for that one browser, through a cookie. It holds until the next
  key or `/_fake/state` switch, which replaces it for every browser, or until that browser loads the page without the
  parameter. Loading the page with the parameter again picks it again. Use this for screenshots: each Playwright
  context keeps its own state.

## What it answers

- `hello` must be the first frame, as `PROTOCOL.md` says. Any other frame before it gets an `error` and is not acted
  on. `PROTOCOL.md` names no error codes, so the code is the one in the `error-minimal` fixture.
- `hello`: sends the state's frames. Stats, engine, media and Pomodoro frames then repeat as a live core's would, with
  the timer and the media position moving. A `time.now` carries this machine's time in place of the fixture's, and
  repeats once a minute.
- `pomodoro.command`: a small stand-in timer answers with `pomodoro.state`. It is not the real timer's rules.
- `input.event`: clears `block_done` and sends the new `pomodoro.state`, by the interim input rule in
  [`device/core/SPEC.md`](../../device/core/SPEC.md). With no notice up it does nothing, and it never says which control it was.
- `media.command`: `play_pause` flips `playing`; every command is answered with `media.state`.
- `action.run`: `action.result` with the same `action_id`, and `re` set to the request's `id`. Without a text
  `action_id` it gets the `error-payload-re` fixture instead.
- `agent.pair`: answers the prompt that is up, as in the `pairing` state above. The first answer counts. One that names
  another `offer` or `rig`, or comes when no prompt is up, is logged and ignored. Without a text `rig` and `offer` and a
  true or false `accepted` it gets the `error-payload-re` fixture.
- While no `agent.link` is `online`, `action.run` and `media.command` get no reply: an offline agent cannot answer, and `PROTOCOL.md`
  defines no reply from the core for a command it could not pass on. The server log says when this happens.
- A frame that is not a v0 envelope from the UI: `error`, and it is not acted on. The rules are those of
  `messages.schema.json`: `v` 0, text `type` and `id`, a whole `ts` of 0 or more, `from` exactly `ui`, an object
  `payload`, an optional text `re`, and no other top-level field. Any type it does not know is ignored.
- A page that stops reading is dropped once 1 MB is waiting for it.
- A WebSocket protocol error (unmasked, split or binary frame, reserved bits, oversized control frame) closes the link.

## Where pairing differs from the real core

- An offer never runs out. The real core ends it after 2 minutes. Send `agent-link-not-paired` to see that.
- A yes always succeeds, half a second later (except in `pairing-not-loopback`). Send another `agent-link-*` fixture within
  that time to see one fail.
- After a no it does not hold back the next prompt, and any fixture replaces any state: it has no rule that keeps
  `pairing_failed` or `device_storage` when `not_paired` follows.
- Each connection has its own state. An answer on one page does not take the prompt away on another.

## Owns

- Which fixtures make up each state: the `STATES` table at the top of `server.js`.

## Must not

- Invent a frame. Every frame it sends is a fixture with a new `id` and `ts`. Where no fixture has the value a state
  needs (an idle Pomodoro), the table overrides one payload field of a fixture, and the test checks the field exists.
  When `PROTOCOL.md` gains a message, add its fixture to `protocol/fixtures/valid` first, then name it in `STATES`.
- Take a dependency. It uses Node built-ins only, with its own small WebSocket server, so there is no install step.
- Change `device/ui`, or be shipped to the device.

## Not decided yet

- `PROTOCOL.md` has no reply from the core to a command that needs an agent that is offline, so the fake core stays
  silent then. If the protocol gains one, add its fixture.
- No fixture says "nothing is playing", and `PROTOCOL.md` does not say what the core sends then. `empty` uses the
  closest one, `media-state-spotify-with-art`: paused, at 0 of 0 ms. Replace it when such a fixture exists.

## How to test

```
node --check tools/fake-core/server.js
node --test tools/fake-core/server.test.js
```

The test starts the server on a free port and checks each state, each reply, the switches and the refusals through
HTTP and the WebSocket.
