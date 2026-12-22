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
cargo run --release -p sidething-device-core -- [--ui <folder>] [--host <ip>] [--port <n>] [config.toml]
```

- Config file, first one found: the argument, `$SIDETHING_CONFIG`, `config/local.toml` relative to the working folder, then the copy of `config/example.toml` built into the binary. A file that was found but cannot be read or parsed stops the core with an error; it does not fall back.
- UI folder: `--ui`, then `$SIDETHING_UI`, then `device/ui` relative to the working folder.
- Address: `127.0.0.1:8765` unless `--host` (an IP address) or `--port` say otherwise. Anything but loopback is for development only, for example `--host 0.0.0.0` to open the UI from the desktop: the link has no login, so whoever can reach the address can drive the device. The core logs a warning.
- With `--host`, open the UI by IP address (`http://<ip>:<port>/`): the Origin check on `/ws` refuses every host name except `localhost`, so by name the page loads but its socket gets a 403.
- Open `http://localhost:8765/` in a desktop browser to see the hello world page.
- Ctrl-C, or SIGTERM on Linux, stops it with exit code 0.

Only `[pomodoro] blocks` is read from the config: each block is `{ phase = "work" | "break", minutes = 1..1440 }`, and there must be at least one.

The hello world page served by the core, in headless Chromium at 800x480, and the notice when a block ends:

![The hello world page with the timer running](../../docs/img/device-core-hello-world.png)
![The full-screen block done notice](../../docs/img/device-core-block-done.png)

## Pomodoro behaviour
- `phase` is `idle` before `start` and after the last block ends. A paused block keeps its phase.
- `remaining_s` is rounded up, so a block shows its full length when it starts.
- `start` after the last block ended begins the session again from the first block. `skip` moves to the next block without a notice; skipping the last block ends the session. `reset` goes back to the first block, stopped.
- Each command first counts the time up to that moment, so a pause keeps what ran and a start does not count the pause.
- When a block ends by itself, `block_done` is `true` in every `pomodoro.state` until the core gets a `pomodoro.command` or an `input.event`. The next block starts right away; the last block ending stops the timer.
- If a block ends in the moment before a command (between two ticks), its notice stays up and the command applies to the timer as it was when sent: `skip` does not also skip the block that just began, and `start` does not restart a session that just ended. `reset` still resets and clears the notice.
- Time the device spends suspended is not counted (guess: the clock is a `std::time::Instant`, which normally stops during suspend on Linux).

## UI link behaviour
The rules are in `protocol/PROTOCOL.md` (UI link, Errors). In short:
- The core sends a UI nothing but `error` until its `hello` (`role: "ui"`, a `version` that is not empty), and acts on nothing it sends before that (`hello_required`, `bad_hello`). Then it sends the current `pomodoro.state`.
- After that, one `pomodoro.state` goes to every greeted UI after each command, when the notice clears, and once a second while the timer runs. It carries no `re`: it is the state, not a reply. With no UI connected, nothing is encoded.
- A frame the protocol crate refuses gets an `error` back, to the sender only: `bad_payload` for a wrong payload, `bad_frame` for anything else. Known types the core does not handle yet, and unknown types, are logged and ignored.
- A frame or message over 8 KiB closes that link. The limit is checked on the frame header, before the body is read.
- `/ws` refuses (403) a request whose `Origin` is not `http://` plus the request's own `Host`, with that host being `localhost` or an IP address. That keeps out pages from other sites, and names pointed at the device by DNS. A request without `Origin` (not a browser page) is let in.
- Text a client sent is cut to 120 characters and escaped before it is logged or sent back, and one connection can cause at most 5 log lines.

## Interim input rule
Until the core reads `/dev/input`, the UI reports the browser's own events as `input.event` frames (ui -> core), and the core uses them only to know there was input (it clears `block_done`). It does not act on which control it was. The kernel key codes were recorded on the device (`docs/input-map.md`): `KEY_1` to `KEY_4` for buttons 1 to 4, `KEY_M` for settings, `KEY_ENTER` for the dial press, and `KEY_ESC` for the back button by the dial (by elimination). On the device the owner saw buttons 1 to 4 switch to their tabs, so Chromium reports those as `1` to `4`. That it reports the others as `m`, `Enter` and `Escape` is a (guess):

| Browser event | `input.event` payload |
| --- | --- |
| `wheel` | `{control: "dial", action: "turn", delta: 1 or -1}` (guess) |
| `keydown` `1` to `4` | `{control: "b1".."b4", action: "press"}` |
| `keydown` `m` or `Escape` | `{control: "settings", action: "press"}` |
| any other `keydown`, and `pointerdown` (touch) | `{control: "dial_press", action: "press"}` |

When the core reads the input device itself, this rule and the ui -> core direction go away.

## Memory
Limit: 15 MB. Measured on Windows 11 (x86-64) with the release build, as working set from `Get-Process`, sampled every 5 s for one minute:

| State | Working set |
| --- | --- |
| Idle, no UI connected | 7.4 MB |
| One UI connected, timer running | 5.6 to 8.0 MB across runs |

The working set of the same build differs from one launch to the next by more than a UI connection costs, so read these as "under 8 MB".

On the Car Thing (Debian kiosk image, an `aarch64-unknown-linux-musl` release build run from a temp folder, measured on 2026-12-22): 0.9 to 1.0 MB resident with one UI connected and the timer running, sampled every 10 s for a minute; peak 1.4 MB. Measure again before and after every feature.

## Dependencies
- `sidething-protocol` (this repo): the envelope and payload types, so the core and the agent cannot disagree about a frame.
- `tokio`: the async runtime, timer, TCP listener and stop signals (ctrl-c, SIGTERM). Current-thread only, with just the features used.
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
