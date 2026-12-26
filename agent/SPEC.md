# agent spec

Headless Rust program on each Windows PC (desktop, laptop). Installs itself as a
Task Scheduler task named `Side Thing agent` that starts when that person signs
in, and runs with no window (a tray icon is still to come).

Two programs from one code base: `side-agent.exe` has no window and is what the
task runs, and `side-agent-setup.exe` is the console one a person types
`install`, `uninstall`, `pair`, `unpair`, `version` or `media` at. They sit in the same folder, and install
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
numbers are from that kind of build: the release build staying under the 25 MB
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
- Pairing. The steps are in PROTOCOL.md; this is what the agent holds to.
  - Opening: `side-agent-setup.exe pair` opens pairing for 2 minutes by writing
    the time and a new random id into a file next to the config, named after it
    (`local.toml.pairing-open`), so two configs in one folder do not open each
    other's pairing. It takes the config's lock, and refuses a config that
    holds a token.
  - Offering: a core that says hello is offered a token only when no token is
    stored, no accepted token is waiting for its proof, the pairing is no more
    than 2 minutes old by the PC's clock, and it is not a pairing this agent
    has ended (below). One offer is out at a time; a link from the same address
    takes over its own offer, and so does any link when the offer was made in a
    pairing that is not the open one any more. Having taken the offer, the
    agent reads the store once more and makes no offer if a token has been
    stored, the pairing is another one, or it is too old by now. A pairing
    file it finds older than 2 minutes at such a hello, it removes, unless
    another link's offer is still out in that pairing or a token accepted in
    it is waiting for its proof.
  - Waiting for the press: up to 2 minutes from the moment the offer was
    sent. A second after each look is done the agent looks again whether the
    pairing file still holds this pairing's id (its age is not judged again),
    and closes the link with `not_paired` if not, or with `unavailable` if the
    file could not be read twice running. That is how `unpair` and a second
    `pair` end an offer. The look runs beside the socket, so an answer is read
    when it arrives. When the time runs out the link is closed without a frame
    and the pairing file removed.
  - A "no": on the link that still has the offer it ends the pairing for this
    agent, removes the pairing file if it is still this pairing's, and is
    answered `pairing_declined`. On a link whose offer a newer link took over
    it ends nothing.
  - A "yes": the token is held in memory until 2 minutes after the offer was
    sent, and the link is counted with the untrusted links again. Any link of
    the device's can prove it in that time.
  - Storing, after a right proof: nothing is written when that same token is
    stored already (that is success) or another one is (`unauthorized`); when
    this agent has ended the pairing; when the 2 minutes are over (the agent
    then looks once more, which waits for a write that is under way, and
    trusts the link if the token is stored after all); or when the pairing
    file does not hold this pairing's id any more. Otherwise the pairing file
    is removed and then the token written, under the config's lock. If the
    file cannot be removed, nothing is written. The write runs off the
    server's thread; when its turn comes, and again right before it changes
    anything, it asks whether it is still wanted, and writes nothing if its
    time is up, the pairing has ended on another link, or its link is gone.
    "Gone" means the agent has closed the link or pushed it out; while the
    agent is reading or writing the config for a link it does not read that
    link's socket, so a device that disconnects in that moment is not noticed
    until the write is done.
  - Failing: when the token cannot be made or stored, or the store has not
    answered within 4 seconds, or by the end of the offer's 2 minutes if that
    is sooner, the device is told `pairing_failed`, the token
    is held no longer, the pairing is ended for this agent and its file is
    removed. A write that had begun to change things by then can still
    finish, and then the token is stored after all.
  - Ended pairings: the agent remembers the last 4 it ended (declined or
    failed) and makes no more offers in them, whether or not their file is
    still there. In memory only: not across a restart of the agent or of its
    listener.
  - Trusting: after the proof, and after storing, the token is read once more
    and has to be the one that was proved. So no new login succeeds once
    `unpair` has returned; a login that had passed that read at that instant
    still gets its `hello`, and is closed by the check on trusted links.
  - `side-agent-setup.exe unpair` takes the token out of the config and then
    removes the pairing file. If the file cannot be removed it fails with
    "pairing may still be open", having removed the token.
- Limits on links: the HTTP upgrade and each frame of a link that is not
  trusted must come within 3 seconds (2 minutes from the offer for its answer).
  At most 3 untrusted links, counted from the TCP accept; one more closes the
  oldest link of the source address that holds the most. At most 2 trusted
  links, and one more replaces the oldest. Untrusted links never push a trusted
  one out. A trusted link gets a ping every 15 seconds, whatever else is sent or
  heard, and is closed when one is due and nothing was heard since the one
  before; it gets a `time.now` every 60 seconds (see Clock), which does not
  count as hearing from it; it is closed when a frame cannot be sent within 5 seconds, and
  when the stored token has stopped being the one it proved. The token is read
  every 15 seconds for that, beside the pings and the socket, whatever arrives
  in between and however long the read takes, so the link is closed
  about 15 seconds after `unpair` at most; a read that fails is tried once more
  a second later, and the two together get 15 seconds, so with a disk that
  does not answer it can be 30. Lines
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
  seconds for it. The file stays, empty. Writers need to be able to write in
  the config's folder: the lock file, the pairing file and the new config are
  all made there. Where the agent can read the folder and not write in it (no
  permission, or a volume that is read-only), it
  still serves a device that is paired, reading the config without the lock,
  and says so in the log, naming the lock file, once each time it starts
  listening; pairing and unpairing do
  not work there. Any other trouble with the lock names the lock file too. `.new.<process>.<count>` files of the config
  and of the pairing file that are older than a minute are removed, and no
  other file. A config given by its bare name is in the current folder. Reads of the store for links are shared: one runs at a time and at
  most one more waits, however many links ask. A read takes the same lock,
  shared, so it never sees a writer half way; nothing depends on the agent
  using a single thread for the disk. Before trust the store gets one stretch of time for each step of a
  link, however often it is asked in that step and a second try included: 4
  seconds from the hello to the challenge, the offer or an error; 4 seconds
  from an accepting answer to the challenge; 9 seconds from the proof to the
  agent's hello, of which a write of the token gets at most 4. That is inside
  the 5, 5 and 10 seconds the device waits. On a trusted link a look gets 15
  seconds. A read that fails is tried once more inside the same stretch, and
  then the link is told `unavailable`, or closed if it was trusted. A pairing file that is there and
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
  Windows gives (`GetTimeZoneInformation`). On a trusted link the agent then
  sends a `time.now` every 60 seconds, the first one 60 seconds after its
  `hello`, with the time and the offset read when the frame is made, so a
  daylight-saving change or a corrected clock reaches the device within a
  minute. It never carries `rough`, and it is never sent before the link is
  trusted. When Windows cannot tell the offset, and on anything but Windows,
  the field is left out of both.

What pairing does not cover: it is trust on first use. While pairing is open,
the first thing that reaches the agent's address gets the offer: any machine or
program that can connect there, another user's included, unless it connects
from one of the PC's own addresses to a `listen` that is not loopback. A program
running as the same user can also open pairing itself and read the token from
the config. Untrusted places can still be taken by a peer that connects from
many source addresses, or forges the device's. The link is not encrypted. Whatever
relays the link while the device pairs sees the token, because `pair.offer`
carries it as plain text; it is only after pairing that a relay cannot learn
it. And whatever relays a trusted link can read and change its frames. A program that
takes the offer accepts it itself, so nobody is asked on the Car Thing: the
press protects the device, not the PC.

The token is the key, and it is stored as plain text in the config. Anyone who
can read that file can prove the token and be trusted by the agent, until the
owner runs `unpair`. Nothing encrypts it and nothing sets who may read it.

How old a pairing is, is judged by the PC's clock. The agent removes the
pairing file when a pairing ends (stored, declined, failed, or its offer ran
out), or when a device it could offer a token to says hello and the file is
more than 2 minutes old. Until then one can remain, also after a crash, a
restart, a failed removal (which the log says), or when the PC's clock was set
back: a file dated in the future is not removed, and looks fresh once the
clock catches up. `unpair` removes it and `pair` replaces it. `unpair` says
"pairing may still be open" when it cannot remove the file; then it has to be
removed by hand.

What the config file does not get: replacing the config writes a new file and
moves it over the old one, so an access list somebody set on the old file by
hand is not kept; the new file has the folder's. The lock is between the
agent's own programs only: an editor that saves the config at the same moment
as the agent writes a token can lose one of the two changes.

- Media: the PC's current media session (`Windows.Media.Control`), the one
  Windows shows in its own volume flyout, so the Spotify app, a video in a
  browser and any other player that tells Windows what it plays are covered
  alike. Only what Windows offers every program is used: the agent never talks
  to a player's own service and never signs in anywhere. The rules for the
  frames are under "Media" in PROTOCOL.md. One thread asks Windows every half
  second, but only while a trusted link is open: the sessions are opened
  when the first one is trusted and let go when the last one closes, and with
  them goes what was playing. Three seconds after they are opened, and after
  each new cover, the agent hands the memory it is not using back to Windows
  (`SetProcessWorkingSetSize`), because loading them touches some 12 MB once.
  The thread keeps the last state worth sending; each trusted link looks every
  250 ms whether there is one it has not sent. A playing track's position is
  counted on from when the player last told it, because many players tell only
  when it jumps. `play_pause`, `next`, `prev`, `seek` and `skip_seconds` are
  done, and so is `volume`: it sets the whole PC's output volume (Core Audio's
  endpoint volume of the default output, the one the PC's volume keys change),
  never one app's and never the mute. The volume is the PC's and not a
  player's, so it is read and set with nothing playing too: it goes out as its
  own `audio.state` in whole percents, when a link is trusted and at each
  change, and the output is asked for again every 5 seconds in case another
  became the default. A seek the player does not offer is answered
  `unsupported`, and so is `volume` when Windows gives no output. A command gets
  5 seconds; one that is still under way then is answered `failed` and may yet
  be done. The cover is the picture the player gave Windows, sent as it is
  (a JPEG or a PNG of at most 512 KiB, anything else is no cover) in
  `media.art` pieces ahead of the `media.state` that names it, once to each
  link and again only after another picture. It is asked for on the first
  four looks at a track, because players give it a moment after the title,
  and every twentieth after that (10 seconds); a look that finds none keeps
  the one before. Nothing makes it smaller: that would need an image decoder. `side-agent-setup.exe media` says in one
  line what Windows reports, and `media play_pause`, `media next` and
  `media prev` do that once first: the same look and the same calls the agent
  makes, for checking a PC by hand. Checked on the owner's desktop only with
  nothing playing (guess: titles, positions and commands against a real player
  are not seen yet).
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
- Exceed 25 MB working set (measured over one minute while polled). The numbers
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
- `windows-sys` (Windows only, `Win32_System_Time`, `Win32_Networking_WinSock` and
  `Win32_System_Threading`): the PC's offset from UTC, the exclusive bind, and handing
  the working set back, none of which the standard library gives. `tokio` already brings this version.
- `hmac` and `sha2` come in through `sidething-protocol`, which computes the proofs;
  the reason is in its SPEC.
- Tests only: `serde_json` to build and read frames, and two more `tokio` features:
  `macros` for `#[tokio::test]` and `io-util` to read a raw TCP stream to its end.

- `windows` 0.101 (Windows only, `Media_Control`, `Storage_Streams` for the
  cover's bytes, the `Win32_Media_Audio` and `Win32_System_Com` groups for the
  PC's volume, and no default features but `std`): the media sessions are a WinRT API, which `windows-sys` does not
  have. It costs memory: see the footprint log.

Still to come:
- `windows` features for Core Audio and power.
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
