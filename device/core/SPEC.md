# device/core spec

The hub on the Car Thing: the Rust crate `sidething-device-core`, one process, one thread (tokio's current-thread runtime). It uses the [`protocol`](../../protocol) crate for every frame. Work on the token file, and every write of the time file, runs on tokio's blocking threads, not on that one.

## Owns
- Device state. Today that is the Pomodoro; later the current screen, deck profile and companion mood.
- Serving `device/ui` as static files and the UI WebSocket at `ws://localhost:8765/ws` (loopback only).
- The link to each agent in the config: login, pairing, reconnecting, and the tokens of the PCs it is paired with.
- The device's clock, set from a trusted agent; the `time.now` it sends the UIs; and the time file that gives it a rough time after a restart.
- Later: reading the dial, buttons and touch from `/dev/input`, passing messages between agents and the UI, Spotify, Bluetooth, voice.

## Must not
- Render anything (that is the UI's job).
- Block the runtime: the Pomodoro does no I/O, the token file is read and written off the runtime's thread, the time file is written off it (and read once at start, before anything is served), and everything else is async.
- Log a token, or an error that repeats a line of the token file.
- Set a clock or settle a token on the word of an agent that has not proved the token on that link.
- Write a rough time back to the time file, set the system's clock from the saved time, or go back from a time an agent gave to a saved one.
- Send a UI a `time.now` while it does not know the time.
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
- Two files are kept next to the config, named after it: `<config>.tokens` (see Agent link behaviour) and `<config>.time` (see Clock). With the built-in example config they go next to `config/local.toml`.

Three things are read from the config:
- `[device] set_clock`: whether to set the system's clock from a trusted agent. Off when it is left out, as in `config/example.toml`; the device's own config turns it on.
- `[pomodoro] blocks`: each block is `{ phase = "work" | "break", minutes = 1..1440 }`, and there must be at least one.
- `[[rigs]]` with a `port`: the core keeps a link to the agent at `host`:`port`. `host` must be an IP address, because the core never looks a name up, and `name` must be `a` to `z`, `0` to `9` and `-`, and not used twice. Two rigs cannot have the same `host` and `port`. A rig without a `port` gets no link, and neither does one whose `host` still starts with `<`, as in `config/example.toml` (the log says so).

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
- After the `pomodoro.state` that answers `hello` comes one `agent.link` for each agent, and then one to every greeted UI when a state changes. The same state is not sent twice in a row. A UI that fell behind gets all of them again, as they are now, and not the older frames it missed.
- `agent.pair` is the only thing that answers a pairing prompt; an `input.event` does not. With `--host` on anything but loopback, `accepted: true` is ignored.
- While the core knows the time, a `time.now` comes after those `agent.link` frames, goes to every greeted UI each time an agent sets the clock, and again when a minute has passed since the last one (counted by the one-second tick). It has `rough: true` while the time is only the saved one, and no `utc_offset_min` while no offset is known. A UI that fell behind gets one with the states. While the core does not know the time it sends none.

## Agent link behaviour
The rules are in `protocol/PROTOCOL.md` (Auth and pairing, Agent links on the UI link). What this crate adds:
- Each agent has a task of its own, which holds one connection at a time. While a connection is open the task reads its socket all the time, also while it waits for a press or for the disk, except while it sends a frame. A frame that cannot be sent within 5 seconds ends the link.
- The tokens are in a file next to the config, named after it with `.tokens` added (`config/local.toml.tokens`, git-ignored). It is written to a `.new` file, flushed and moved over the old one, and on Unix only the core's user can read it. It holds the tokens as plain text. The core's user must be able to write in the config's folder, or no pairing can be stored (guess: not checked on the device).
- The file is read once, before the first connect. While it cannot be read, or is damaged, the core connects to nobody and shows `device_storage`: it cannot tell "not paired" from "cannot tell". It does not write over a damaged file; the owner has to remove it.
- To unpair on the device, stop the core, delete the file or the agent's part of it, and start the core.
- A change that could not be written is written before the next connect, or tried again then. That try gets 5 seconds, and the core connects whether or not it worked. At most one piece of disk work per agent is under way. One that hangs is waited for again, not started twice.
- A write of an accepted token that has not begun when its link ends or its time is up is not done. One that has begun can finish; the core does not use that token, and writes the file again, unless it restarts before that; then the token is pending until the agent settles it.
- The log gets a line about an agent only when it differs from the last one, and at most 10 a minute for each agent; a line that says how many were left out can come on top. Only the kind of a bad frame is logged, and of an `error` only its code.
- After a no, an offer nobody answered, or a yes that could not be saved, the person is not asked about that agent again for 1 minute, doubling each time up to 15 minutes. An offer in that time ends the link, and the state is `not_paired` (or stays `device_storage` or `pairing_failed`). A trusted link sets the wait back to 1 minute. It is kept in memory, so a restart of the core ends it.
- A `time.now` from a trusted agent sets the clock, as the `time_ms` of its `hello` does. One with `rough: true` is logged and ignored: an agent never sends that. Before trust it is a frame out of turn, and the link is closed. Other messages from a trusted agent are logged and ignored until their tickets are built.
- The first random bytes are asked for off the runtime's thread, because Linux can make the first caller after power-on wait (guess: whether that happens on the device is not known). While that takes longer than 5 seconds the state is `offline`, and the core connects once it has them.
- An `audio.state` from a trusted agent, the PC's volume, goes to every greeted UI as the agent sent it. The core keeps the last one of each agent while its link is `online`, sends it to a UI that arrives, and forgets it when the link is not `online` any more. A `volume` command needs no player: it goes to the agent whose player the UIs show when that agent has said its volume, or else to the agent that said its volume last; with none, the UI gets `error` `no_player`.
- A `media.state` from a trusted agent goes to every greeted UI as the agent sent it, with `from` still `agent:<rig>`. The core keeps the last one of each agent while its link is `online`, sends it to a UI after the `agent.link` frames with a playing track counted on to that moment, and forgets it when the link is not `online` any more. A `media.command` from a UI goes to the agent whose player is the newest that plays, or else the newest; with none, the UI gets `error` `no_player`. An `error` an agent answers a command with is logged and not passed on yet. A cover comes as `media.art` pieces: the link puts them together (in order from 0, at most 16 pieces and 512 KiB, a name of 16 hex characters; anything else drops the picture), the hub keeps the last 4 of each agent in memory, and `/art/<key>` serves one with its kind, for the browser to keep, and with `Access-Control-Allow-Origin: *`, so a UI loaded from another address can read its pixels for the cover's colour. In a `media.state` the agent's `art:<key>` becomes `/art/<key>` when that picture is held and is left out when it is not. Covers add up to 2 MB of memory for each agent at most (not measured). The rules are under "Media" in PROTOCOL.md.

**Clock.** With `set_clock = true` the core sets the system clock from `time_ms` when a link is trusted. Linux allows that to root or with `CAP_SYS_TIME`; `device/system/sidething-core.service` runs the core as an ordinary user with `CAP_SYS_TIME` and no other capability (guess: not tried on the device). When it is refused, which it always is on other systems than Linux, the core says so once in the log. Then, and without `set_clock`, the core leaves the system clock alone and keeps the difference in memory: the `ts` of its frames follow the PC's time, and nothing else on the device does. `utc_offset_min` is kept in memory and sent to the UI in `time.now`. Nothing checks whether the PC's time is plausible: a trusted PC with a wrong clock is believed. The Pomodoro counts on a clock that none of this moves. Whether a clock the core sets is kept over a power cut, or set back by a time service on the image, is not known (guess).

**Knowing the time.** The clock is in one of three states: it was never told the time, it has a rough one (the saved time, counted on), or a sure one (an agent set it). It only ever moves up that list. The `ts` of a frame is always there; without a time it is the system's clock, whatever that says.

**Time file.** `<config>.time`, next to the config like the token file and written the same way (to a `.new` file, flushed, moved over the old one). It is two lines of text, `unix_ms = <n>` and, when an offset is known, `utc_offset_min = <n>`, and it is safe to delete. `.gitignore` covers it next to `config/local.toml` only.
- At start the core reads it and counts on from that time, as rough. It counts with the system's clock, as it does after a set (guess: nothing else moves that clock on the device while no PC is linked). No file is normal. A damaged one is logged once and ignored; the next save replaces it.
- It is written when an agent sets the clock and 5 minutes after each write, only while the time is sure. An agent sets the clock once a minute, so a set gets a write of its own only when it changes something: the first one, a new offset, or a time that is 2 seconds or more from what the file holds counted on. That spares the flash about four writes in five (guess: the wear was not measured). So the file is never more than 5 minutes behind.
- A write that fails is logged once, until one works or fails in another way, and is tried again at the next set or 5 minutes later. One write is under way at a time; a disk that hangs holds up only the saving.
- A core that sets the system's clock still does that only from an agent. The saved time is kept as a difference in memory.

## Interim input rule
Until the core reads `/dev/input`, the UI reports the browser's own events as `input.event` frames (ui -> core), and the core uses them only to know there was input (it clears `block_done`). It does not act on which control it was. The kernel key codes were recorded on the device (`docs/input-map.md`): `KEY_1` to `KEY_4` for buttons 1 to 4, `KEY_M` for settings, `KEY_ENTER` for the dial press, and `KEY_ESC` for the back button by the dial (by elimination). On the device the owner saw buttons 1 to 4 switch to their tabs, so Chromium reports those as `1` to `4`. That it reports the others as `m`, `Enter` and `Escape` is a (guess):

| Browser event | `input.event` payload |
| --- | --- |
| `wheel` | `{control: "dial", action: "turn", delta: 1 or -1}` |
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
| One UI connected, timer running, before the agent link (2026-12-22) | 6.1 MB |
| The same, with the agent link built in and no agent in the config (2026-12-22) | 6.2 MB |
| The same, with one trusted link to a fake agent that pings every 15 s (2026-12-22, commit `b6e4b7e`) | 6.3 to 6.4 MB |

The working set of the same build differs from one launch to the next by more than a UI connection costs, so read these as "under 8 MB".

On the Car Thing (Debian kiosk image, an `aarch64-unknown-linux-musl` release build run from a temp folder, measured on 2026-12-22): 0.9 to 1.0 MB resident with one UI connected and the timer running, sampled every 10 s for a minute; peak 1.4 MB. That was before the agent link; with it, it is not measured on the device yet. Measure again before and after every feature.

`time.now` and the time file add one task that sleeps, one small frame a minute and a write of under 100 bytes at most once a minute. Not measured yet, on either machine.

## Dependencies
- `sidething-protocol` (this repo): the envelope and payload types, so the core and the agent cannot disagree about a frame.
- `tokio`: the async runtime, timer, TCP listener and stop signals (ctrl-c, SIGTERM). Current-thread only, with just the features used.
- `axum`: the HTTP server and the WebSocket upgrade for `/ws` in one crate, on top of tokio. Default features are off; only `http1`, `tokio` and `ws` are on.
- `tower-http` (feature `fs` only): `ServeDir`, which serves the UI folder with content types and refuses `..` paths, so the core does not carry its own file server.
- `serde`: derives the config structs.
- `toml` (parser only, no writer): reads the config file, the token file and the time file.
- `tokio-tungstenite` 0.29 (`handshake` only, no TLS): the WebSocket client for the agent link. 0.29 is what `axum` uses, so it is built once.
- `futures-util` (`sink`): `send` and `next` on that client's stream. In the tree already.
- `getrandom` 0.3: the operating system's random source for a nonce. The standard library has none. In the tree already, through `tungstenite`.
- `libc` (Linux only): `clock_settime`, which the standard library does not have. In the tree already, through `tokio`.

Test only, not in the device build:
- `tokio-tungstenite` with its default features: `connect_async`, so the tests talk to the core the way the UI does.
- `sidething-agent` (this repo): the real agent's server, to pair with it end to end.
- `tokio` with `test-util` and `io-util`: time that a test moves, and streams in memory.
- `serde_json`: builds and reads the test frames.

## Layout
- `src/pomodoro.rs`: the Pomodoro state machine. No I/O; time comes from a `Clock`.
- `src/clock.rs`: `Clock` and `SetClock`, the real `SystemClock`, and `FakeClock` for tests. Also how well the time of day is known.
- `src/config.rs`: reads the blocks and the agents from the config.
- `src/agent.rs`: the link to one agent. `src/agent/tests.rs`: every step of it against a scripted agent, with tokio's time paused.
- `src/tokens.rs`: the token file.
- `src/timefile.rs`: the time file, and the task that keeps it written.
- `src/hub.rs`: the HTTP server, `/ws`, frame handling, the one-second tick and `time.now`.
- `src/main.rs`: command line and start-up.
- `tests/websocket.rs`: the core through its WebSocket, with a fake clock.
- `tests/agent_link.rs`: `agent.link` and `agent.pair` through the WebSocket, and pairing with the real agent over TCP.

## Test
From the repo root: `cargo test -p sidething-device-core` (or `cargo test --workspace`).
