# agent spec

Headless Rust program on each Windows PC (desktop, laptop). Installs itself as a
Task Scheduler task named `Side Thing agent` that starts when that person signs
in, and runs with no window (a tray icon is still to come).

Two programs from one code base: `side-agent.exe` has no window and is what the
task runs, and `side-agent-setup.exe` is the console one a person types
`install`, `uninstall` or `version` at. They sit in the same folder, and install
registers the windowless one sitting next to itself. Given nothing to do, the
agent opens its log, writes one start line, serves the protocol WebSocket and
otherwise waits without asking for CPU — it must not exit on its own, because the
task checks every five minutes and would start it again. The pollers start next
to the server, each with its own ticket.

## Owns
- WebSocket server on `/ws` (protocol v0), on the one address in the config and
  nowhere else. `0.0.0.0` and `::` are refused, with a line in the log that says
  why. Without a config that names an address, nothing is served. A handshake
  that carries an `Origin` header is refused, so a web page open on the PC cannot
  reach the agent. At most 4 links at once, frames up to 64 KiB.
- Auth and pairing, as in the "Auth and pairing" part of
  [`protocol/PROTOCOL.md`](../protocol/PROTOCOL.md): every link shows the shared
  token in its `hello` before anything else is read; an agent with no token
  offers a new one, and keeps it only when the device accepts.
- Config: the `[agent]` table (`rig`, `listen`, `token`) of the file that
  `SIDETHING_CONFIG` names, or else `%LOCALAPPDATA%\side-agent\local.toml`, next to
  the log and in no repository. When a device accepts pairing, the token is
  written there and every other line is kept. Deleting the `token` line unpairs.
  While the file or the address is not there yet, the agent says so once and
  tries again every 5 seconds. Whether a listener survives the Car Thing being
  unplugged and plugged back in is not checked on hardware (guess).
- Clock: the agent's `hello` carries the PC's time and its offset from UTC, which
  Windows gives (`GetTimeZoneInformation`).
- Media: Windows media sessions (GSMTC, `Windows.Media.Control`) for title, timeline, play/pause, skip, seek. Per-app volume via Core Audio.
- Stats: CPU/RAM (Win32), GPUs via NVML (all rigs are NVIDIA), CPU package power (may need elevation, guess).
- Engines: plugins in `src/engines/` poll llama.cpp `/metrics` + `/health`, Basalt `:<basalt-port>/metrics?format=prometheus`, Strata (endpoint TBD). Read the loaded model live every poll.
- Actions: launch, hotkey, multi-action, script, from `config/*.toml`. Reload the file when it changes.
- Power: sleep, shutdown, and Wake-on-LAN packets for the other rig.
- Desktop only: relay Laptop agent messages to device core.
- Task: register and remove `Side Thing agent` through `schtasks.exe`, which sits
  behind an interface so the tests answer for Windows. Starts when this user signs
  in, normal rights, checked every five minutes for good, one copy at a time, no
  time limit, normal priority, not stopped on battery, definition written as UTF-16 little endian
  with a byte order mark and its elements in schema order.
- Log: `%LOCALAPPDATA%\side-agent\agent.log`, 256 KB and one `.old` behind
  it. Each line opens and closes the file, so two copies can share it. A line that
  cannot be written is dropped and the agent carries on.

## Must not
- Use a browser engine or a managed runtime.
- Exceed 20 MB working set (measured over one minute while polled). The numbers
  are kept in [docs/agent-footprint.md](../docs/agent-footprint.md).
- Run scripts that are not in config.
- Run the real `schtasks.exe`, or install or uninstall, from a test: those tests
  write only in temporary folders.
- Take a dependency the standard library can already cover.
- Write the token to the log, to the console or into an error message.
- Listen on a wildcard address, or read anything but `hello` and `pair.answer`
  from a link that has not shown the token.

## Dependencies (add as each feature lands, with a reason)
In use:
- `sidething-protocol`: the envelope, the payloads and `Token`, shared with the device core.
- `tokio` (`rt`, `net`, `time`, one thread): the socket, and the time limits on a link.
- `tokio-tungstenite` (`handshake` only, no TLS): the WebSocket handshake and framing.
- `futures-util` (`sink`): `send` and `next` on the WebSocket, which `tokio-tungstenite`
  hands out as a `Sink` and a `Stream`. It is in the tree already.
- `toml_edit`: reads `[agent]` and writes the token back without losing the
  owner's comments, which `toml` would drop. It replaces `toml` in this list.
- `getrandom`: the operating system's random source for a new token. The standard
  library has none. It is in the tree already, through `tungstenite`.
- `windows-sys` (Windows only, `Win32_System_Time`): the PC's offset from UTC, which
  the standard library does not give. `tokio` already brings this version.
- Tests only: `serde_json` to build and read frames, `tokio`'s `macros` for `#[tokio::test]`.

Still to come:
- `windows` (Microsoft's crate) for GSMTC, Core Audio, power.
- `serde`/`serde_json` for messages the agent builds itself.
- `nvml-wrapper` for GPU stats.

Nothing was added for installing, the task definition and the log: the standard
library covers all three, and `schtasks.exe` comes with Windows. The crate still
builds anywhere; Windows-only code goes behind `#[cfg(windows)]`, and the
definition and log tests are not Windows-only.

## How to test

From the repo root: `cargo test -p sidething-agent`. The server is tested through
its WebSocket on a loopback address, with a clock and a token store the test owns
(`src/server/tests.rs`). No test listens anywhere but `127.0.0.1`.

To try it by hand, point `SIDETHING_CONFIG` at a file with `listen = "127.0.0.1:<port>"`
under `[agent]` and run `cargo run -p sidething-agent`.
