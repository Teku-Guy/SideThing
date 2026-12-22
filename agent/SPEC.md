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

## Releases
A tag `agent-v<version>` makes `.github/workflows/agent-release.yml` build both
programs for Windows x64 with `--locked` and publish them on GitHub Releases with
`SHA256SUMS.txt`. The tag must match `version` in `Cargo.toml`. The release build
links the C runtime in (`crt-static`) and the workflow fails if either program
still imports `VCRUNTIME140.dll`, because a fresh Windows PC may not have that
file (guess). A plain `cargo build` does not link it in, and the footprint
numbers are from that kind of build: the release build staying under the 20 MB
limit is not measured yet (guess). The programs are not code-signed.

## Owns
- WebSocket server on `/ws` (protocol v0), on the one address in the config and
  nowhere else. `0.0.0.0` and `::` are refused, with a line in the log that says
  why. Any other address is taken, a LAN one included; one that is not loopback,
  link-local or private gets a warning in the log. Without a config that names
  an address, nothing is served. A handshake that carries an `Origin` header is
  refused, so a web page open on the PC cannot reach the agent. Frames up to
  64 KiB. On Windows the socket is bound with `SO_EXCLUSIVEADDRUSE`. After 5
  accept errors in a row the listener is given up, every link it started is
  closed, and it is bound again; a pairing that was under way ends with it, and
  the device is offered a token again while pairing is still open. That
  accepting fails at all when the USB link is unplugged is a guess: nobody has
  seen yet what Windows does then (guess).
- Auth, as in the "Auth and pairing" part of
  [`protocol/PROTOCOL.md`](../protocol/PROTOCOL.md): the core's `hello` (its
  `role`, `from`, `version` and `nonce` are checked) is answered with a
  challenge, both sides prove the token with HMAC-SHA256 over two fresh nonces,
  and nothing else is read until the core's proof is right. A paired link never
  carries the token. Errors follow the rule of the "Errors" part: `re` in the
  envelope and the payload, `bad_frame` for a bad envelope and `bad_payload` for
  a payload that does not fit. An `id` longer than 64 bytes is not repeated as `re`.
- Pairing: an agent with no token offers one only while the person at the PC
  has opened pairing with `side-agent-setup.exe pair`, which is good for 2
  minutes. That command writes the time and a random id into a file next to the
  config, named after it (`local.toml.pairing-open`), so two configs in one
  folder do not open each other's pairing; the agent looks for it when a core
  says hello. One
  offer is out at a time; the same address asking again takes its own offer
  over. Before an offer goes out the agent looks once more that the pairing is
  still open and that no token was stored meanwhile. The token is written to
  the config only after the device has accepted and proved it, only within 2
  minutes of the offer, only if the pairing it was offered in is still the open
  one, and never over another token; the same token proved on a second link
  counts as stored. An accepted token that is not stored yet is held in memory,
  until 2 minutes after the offer was sent, so a link lost in between is made
  good by the device's next link. A link is trusted only if the token it proved
  is still the stored one after the proof, so no new login succeeds once
  `unpair` has returned; a login that is at that last step at that instant can
  still finish, and is closed by the 15-second check like any trusted link. A
  pairing file that cannot be removed is an error, for `unpair` too ("pairing
  may still be open"), and then no token is stored. When the token cannot be
  made or written, or the write does not come back within 4 seconds, the
  accepted token is dropped, the device is told `pairing_failed`, and the agent
  makes no more offers in that pairing, whether or not its file is still there:
  the person runs `pair` again. A write that only gets its turn after the link
  stopped waiting stores nothing. `pair` refuses a config that holds a token,
  and looks under the lock. After a "no" on the device no more offers are made
  in that pairing either, also when its file could not be removed; a "no" on a
  link whose offer a newer link took over ends nothing. Which pairing is over
  is kept in memory only, so it does not outlive a restart of the agent or of
  its listener. `side-agent-setup.exe unpair` removes the token and
  ends a pairing that is under way; so does running `pair` again. A link with
  an offer out is closed with `not_paired` within about a second of either (it
  looks once a second), an offer from a pairing that is no longer the open one
  gives way to any new link, and an accepted token that is not stored yet is
  dropped. A "no" on the device closes only the pairing its offer was made in.
- Limits on links: the HTTP upgrade and each frame of a link that is not
  trusted must come within 3 seconds (2 minutes from the offer for its answer).
  At most 3 untrusted links, counted from the TCP accept; one more closes the
  oldest link of the source address that holds the most. At most 2 trusted
  links, and one more replaces the oldest. Untrusted links never push a trusted
  one out. A trusted link gets a ping every 15 seconds, whatever else is sent or
  heard, and is closed when one is due and nothing was heard since the one
  before; it is closed when a frame cannot be sent within 5 seconds, and
  about 15 seconds at most after the stored token stops being the one it proved:
  the token is read every 15 seconds whatever arrives in between (16 seconds
  when that read fails and is tried once more a second later, plus the time the
  read itself takes). Lines
  about refused links, bad frames and unknown types are logged at most 10 times
  a minute between them.
- Links from this PC: unless `listen` is a loopback address, a link whose
  source address is one of the PC's own is dropped, because the device core
  connects from its own address and a program running directly on the PC
  normally connects from one of the PC's. A virtual machine or WSL on the PC
  has its own address and is not caught. When the check itself fails for any
  reason but "not an address of this machine", the link is dropped. This is not
  checked on hardware (guess): it rests on the Car Thing's end of the USB link
  having its own address. It also means the agent cannot be tried by hand from
  the same PC on its real address: for that, set `listen` to `127.0.0.1:<port>`.
- Config: the `[agent]` table (`rig`, `listen`, `token`) of the file that
  `SIDETHING_CONFIG` names, or else `%LOCALAPPDATA%\side-agent\local.toml`, next to
  the log and in no repository. The token is read from it for every new link and
  every 15 seconds on an open one, so `unpair`, or removing the `token` line,
  unpairs without a restart. `rig` and `listen` are read when the agent starts
  listening, so changing those does need one. The rig name is `rig` under
  `[agent]`, or else `SIDETHING_RIG`, or else `desktop`. Writers (`pair`, `unpair` and the agent) take turns through the
  operating system's lock on a `local.toml.lock` file (`File::try_lock`, which
  needs Rust 1.89 or newer): it goes with its holder, so a crash leaves nothing
  to clean up, and nobody takes a lock that is held. A writer waits up to 2
  seconds for it. The file stays, empty. `.new.<process>.<count>` files of the config
  and of the pairing file that are older than a minute are removed, and no
  other file. A config given by its bare name is in the current folder. Reads of the store for links are shared: one runs at a time and at
  most one more waits, however many links ask. A read takes the same lock,
  shared, so it never sees a writer half way; nothing depends on the agent
  using a single thread for the disk. A link waits for the store 4 seconds in
  all before trust, a second try included, which is inside the 5 seconds the
  device waits, and 15 on a trusted link; a read that fails is tried once
  more, and then the link is told `unavailable`, or closed if it was trusted. A pairing file that is there and
  cannot be read is such a failure, not a closed pairing; the token is written to a
  `local.toml.new.<pid>.<n>` file, flushed to disk and moved over the old
  config, on a thread of its own. Nothing sets or checks who may write these
  files: under `%LOCALAPPDATA%` Windows lets only this person's programs, and a
  config named by `SIDETHING_CONFIG` is only as closed as its folder. If the
  config is inside a git work tree the agent and `pair` say so; the repo's
  `.gitignore` covers `config/local.toml*`, which takes in the lock, the pairing
  file and the half-written files.
  While the file or the address is not there yet, the agent says so once and
  tries again every 5 seconds. Whether the address comes back by itself after
  the Car Thing is unplugged and plugged back in is not checked on hardware
  (guess).
- Clock: the agent's `hello` carries the PC's time and its offset from UTC, which
  Windows gives (`GetTimeZoneInformation`). The offset is the one in force when
  the `hello` is sent, so it is stale after a daylight-saving change until the
  next link. When Windows cannot tell, and on anything but Windows, the field is
  left out.

What pairing does not cover: it is trust on first use. While pairing is open,
the first thing that reaches the agent's address gets the offer: any machine or
program that can connect there, another user's included, unless it connects
from one of the PC's own addresses to a `listen` that is not loopback. A program
running as the same user can also open pairing itself and read the token from
the config. Untrusted places can still be taken by a peer that connects from
many source addresses, or forges the device's. The link is not encrypted, and
whatever relays a trusted link can read and change its frames. A program that
takes the offer accepts it itself, so nobody is asked on the Car Thing: the
press protects the device, not the PC.

The token is the key, and it is stored as plain text in the config. Anyone who
can read that file can prove the token and be trusted by the agent, until the
owner runs `unpair`. Nothing encrypts it and nothing sets who may read it.

How old a pairing is, is judged by the PC's clock. `pair`, `unpair` and a
finished pairing remove the pairing file; when one of them cannot, it says so
and the file has to be removed by hand, because setting the PC's clock back
can make a pairing file that was left behind look fresh again.

What the config file does not get: replacing the config writes a new file and
moves it over the old one, so an access list somebody set on the old file by
hand is not kept; the new file has the folder's. The lock is between the
agent's own programs only: an editor that saves the config at the same moment
as the agent writes a token can lose one of the two changes.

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
- `tokio-tungstenite` 0.29 (`handshake` only, no TLS): the WebSocket handshake and
  framing. 0.29 and not the newest, because that is the one `axum` brings into the
  device core, and the workspace builds it once.
- `futures-util` (`sink`): `send` and `next` on the WebSocket, which `tokio-tungstenite`
  hands out as a `Sink` and a `Stream`, and `select` to stop a link that has to make
  room. It is in the tree already.
- `toml_edit`: reads `[agent]` and writes the token back without losing the
  owner's comments, which `toml` would drop. It replaces `toml` in this list.
- `getrandom` 0.3: the operating system's random source for a new token or nonce. The standard
  library has none. It is in the tree already, through `tungstenite`.
- `windows-sys` (Windows only, `Win32_System_Time` and `Win32_Networking_WinSock`): the
  PC's offset from UTC and the exclusive bind, neither of which the standard library
  gives. `tokio` already brings this version.
- `hmac` and `sha2` come in through `sidething-protocol`, which computes the proofs;
  the reason is in its SPEC.
- Tests only: `serde_json` to build and read frames, and two more `tokio` features:
  `macros` for `#[tokio::test]` and `io-util` to read a raw TCP stream to its end.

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
