# agent spec

Headless Rust program on each Windows PC (desktop, laptop). Installs itself as a
Task Scheduler task named `Side Thing agent` that starts when that person signs
in, and runs with no window (a tray icon is still to come).

Two programs from one code base: `side-agent.exe` has no window and is what the
task runs, and `side-agent-setup.exe` is the console one a person types
`install`, `uninstall`, `pair`, `unpair` or `version` at. They sit in the same folder, and install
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
  reach the agent. Frames up to 64 KiB. On Windows the socket is bound with
  `SO_EXCLUSIVEADDRUSE`, so no other program can share the address.
- Auth, as in the "Auth and pairing" part of
  [`protocol/PROTOCOL.md`](../protocol/PROTOCOL.md): the core's `hello` (its
  `role` and `from` are checked) is answered with a challenge, both sides prove
  the token with HMAC-SHA256 over two fresh nonces, and nothing else is read
  until the core's proof is right. A paired link never carries the token.
- Pairing: an agent with no token offers one only while the person at the PC
  has opened pairing with `side-agent-setup.exe pair`, which is good for 2
  minutes. That command writes the time into a `pairing-open` file next to the
  config; the agent looks for it when a core says hello. One offer is out at a
  time. The token is written to the config only after the device has accepted
  and proved it; until then it is held in memory, for 2 minutes from the offer,
  so a link lost in between is made good by the device's next link.
  `side-agent-setup.exe unpair` removes the token.
- Limits on links: each frame of a link that is not trusted must come within 3
  seconds (2 minutes for the answer to an offer). At most 3 untrusted links, and
  one more closes the oldest; at most 2 trusted links, and one more replaces the
  oldest. Untrusted links never push a trusted one out. A trusted link that is
  silent for 15 seconds is pinged, and closed after 15 more.
- Config: the `[agent]` table (`rig`, `listen`, `token`) of the file that
  `SIDETHING_CONFIG` names, or else `%LOCALAPPDATA%\side-agent\local.toml`, next to
  the log and in no repository. The token is read from it for every new link, so
  removing the `token` line (or `unpair`) unpairs without a restart; a link that
  is already open stays until it closes. `rig` and `listen` are read when the
  agent starts listening. The rig name is `rig` under `[agent]`, or else
  `SIDETHING_RIG`, or else `desktop`. The token is written by replacing the
  file: new text to a file beside it, flushed to disk, then moved over the old
  one, on a thread of its own. If the config is inside a git work tree the agent
  and `pair` say so, because the token must not be committed; it is not refused,
  since an ignored `config/local.toml` is a fair place for it.
  While the file or the address is not there yet, the agent says so once and
  tries again every 5 seconds. Whether a listener survives the Car Thing being
  unplugged and plugged back in is not checked on hardware (guess).
- Clock: the agent's `hello` carries the PC's time and its offset from UTC, which
  Windows gives (`GetTimeZoneInformation`). The offset is the one in force when
  the `hello` is sent. On anything but Windows the offset is given as 0: the
  agent is Windows-only in v1 and nothing looks the zone up elsewhere.

What pairing does not cover: it is trust on first use. While pairing is open, the
first thing to connect gets the offer, and a program running as the same user
could be that thing, could open pairing itself, and could read the token from
the config. The agent defends against other users, other machines and web pages,
not against the signed-in user's own programs. The link is not encrypted.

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
- Listen on a wildcard address, or read anything but `hello`, `pair.answer` and
  `auth.proof` from a link that has not proved the token.
- Offer a token while pairing is not open, or send one on a paired link.
- Tell a peer that is not trusted what went wrong on the PC: it gets a fixed
  text, and the detail goes to the log.

## Dependencies (add as each feature lands, with a reason)
In use:
- `sidething-protocol`: the envelope, the payloads and `Token`, shared with the device core.
- `tokio` (`rt`, `net`, `time`, `sync`, one thread plus one for file writes): the
  socket, the time limits on a link, and the signal that closes a link to make room.
- `tokio-tungstenite` (`handshake` only, no TLS): the WebSocket handshake and framing.
- `futures-util` (`sink`): `send` and `next` on the WebSocket, which `tokio-tungstenite`
  hands out as a `Sink` and a `Stream`, and `select` to stop a link that has to make
  room. It is in the tree already.
- `toml_edit`: reads `[agent]` and writes the token back without losing the
  owner's comments, which `toml` would drop. It replaces `toml` in this list.
- `getrandom`: the operating system's random source for a new token or nonce. The standard
  library has none. It is in the tree already, through `tungstenite`.
- `windows-sys` (Windows only, `Win32_System_Time` and `Win32_Networking_WinSock`): the
  PC's offset from UTC and the exclusive bind, neither of which the standard library
  gives. `tokio` already brings this version.
- `hmac` and `sha2` come in through `sidething-protocol`, which computes the proofs;
  the reason is in its SPEC.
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
under `[agent]` and run `cargo run -p sidething-agent`. `cargo run -p sidething-agent -- pair`
with the same variable opens pairing.
