# device/core spec

The hub on the Car Thing: the Rust crate `sidething-device-core`, one process, one thread (tokio's current-thread runtime). It uses the [`protocol`](../../protocol) crate for every frame.

## Owns
- Device state. Today that is the Pomodoro; later the current screen, deck profile and companion mood.
- Serving `device/ui` as static files and the UI WebSocket at `ws://localhost:8765/ws` (loopback only).
- Later: reading the dial, buttons and touch from `/dev/input`, client connections to agents, Spotify, Bluetooth, voice.

## Must not
- Render anything (that is the UI's job).
- Block the runtime: the Pomodoro does no I/O, and everything else is async.
- Go over 15 MB of memory (see Memory).
- Read the time anywhere but through `clock::Clock`, so tests never sleep through a block.

## Run it
From the repo root:

```
cargo run --release -p sidething-device-core -- [--ui <folder>] [config.toml]
```

- Config file: the argument, then `$SIDETHING_CONFIG`, then the copy of `config/example.toml` built into the binary. A file that was named but cannot be read or parsed stops the core with an error; it does not fall back.
- UI folder: `--ui`, then `$SIDETHING_UI`, then `device/ui` relative to the working folder.
- Open `http://localhost:8765/` in a desktop browser to see the hello world page.

Only `[pomodoro] blocks` is read from the config: each block is `{ phase = "work" | "break", minutes = 1..1440 }`, and there must be at least one.

## Pomodoro behaviour
- `phase` is `idle` before `start` and after the last block ends. A paused block keeps its phase.
- `remaining_s` is rounded up, so a block shows its full length when it starts.
- `start` after the last block ended begins the session again from the first block. `skip` moves to the next block without a notice; skipping the last block ends the session. `reset` goes back to the first block, stopped.
- Each command first counts the time up to that moment, so a pause keeps what ran and a start does not count the pause.
- When a block ends by itself, `block_done` is `true` in every `pomodoro.state` until the core gets a `pomodoro.command` or an `input.event`. The next block starts right away; the last block ending stops the timer.
- One `pomodoro.state` goes to every connected UI on connect, after each command, when the notice clears, and once a second while the timer runs. It carries no `re`: it is the state, not a reply.
- A frame the protocol crate refuses gets an `error` back, to the sender only, with `re` set to the frame's id when it had one. Code `bad_payload` for a wrong payload, `bad_frame` for anything else. Known types the core does not handle yet, and unknown types, are logged and ignored. A frame over 8 KiB closes that link.

## Interim input rule
Until the core reads `/dev/input`, the UI reports the browser's own events as `input.event` frames (ui -> core), and the core uses them only to know there was input (it clears `block_done`). It does not act on which control it was. The mapping is a guess until `docs/input-map.md` is filled in from the device:

| Browser event | `input.event` payload |
| --- | --- |
| `wheel` | `{control: "dial", action: "turn", delta: 1 or -1}` (guess) |
| `keydown` `1` to `4` | `{control: "b1".."b4", action: "press"}` (guess) |
| `keydown` `m` | `{control: "settings", action: "press"}` (guess) |
| any other `keydown`, and `pointerdown` (touch) | `{control: "dial_press", action: "press"}` |

When the core reads the input device itself, this rule and the ui -> core direction go away.

## Memory
Limit: 15 MB. Measured on Windows 11 (x86-64) with the release build, as working set from `Get-Process`, sampled every 5 s for one minute:

| State | Working set |
| --- | --- |
| Idle, no UI connected | 7.5 MB |
| One UI connected, timer running | 8.0 MB |

Not yet measured on the Car Thing (aarch64 Linux, RSS): expected to be similar or lower (guess). Measure again before and after every feature.

## Dependencies
- `sidething-protocol` (this repo): the envelope and payload types, so the core and the agent cannot disagree about a frame.
- `tokio`: the async runtime, timer and TCP listener. Current-thread only, with just the features used.
- `axum`: the HTTP server and the WebSocket upgrade for `/ws` in one crate, on top of tokio. Default features are off; only `http1`, `tokio` and `ws` are on.
- `tower-http` (feature `fs` only): `ServeDir`, which serves the UI folder with content types and refuses `..` paths, so the core does not carry its own file server.
- `serde`: derives the config structs.
- `toml` (parser only, no writer): reads the config file.

Test only, not in the device build:
- `tokio-tungstenite`: a WebSocket client, so the tests talk to the core the way the UI does. Same version axum uses, so it is built once.
- `futures-util`: `send` and `next` on that client's stream.
- `serde_json`: builds and reads the test frames.

## Layout
- `src/pomodoro.rs`: the Pomodoro state machine. No I/O; time comes from a `Clock`.
- `src/clock.rs`: `Clock`, the real `SystemClock`, and `FakeClock` for tests.
- `src/config.rs`: reads the blocks from the config.
- `src/hub.rs`: the HTTP server, `/ws`, frame handling and the one-second tick.
- `src/main.rs`: command line and start-up.
- `tests/websocket.rs`: the core through its WebSocket, with a fake clock.

## Test
From the repo root: `cargo test -p sidething-device-core` (or `cargo test --workspace`).
