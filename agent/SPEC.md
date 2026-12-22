# agent spec

Headless Rust program on each Windows PC (desktop, laptop). Installs itself as a
Task Scheduler task named `Side Thing agent` that starts when that person signs
in, and runs with no window (a tray icon is still to come).

Two programs from one code base: `side-agent.exe` has no window and is what the
task runs, and `side-agent-setup.exe` is the console one a person types
`install`, `uninstall` or `version` at. They sit in the same folder, and install
registers the windowless one sitting next to itself. Given nothing to do, the
agent opens its log, writes one start line and waits without asking for CPU — it
must not exit on its own, because the task checks every five minutes and would
start it again. The server and the pollers start where that wait begins (#34).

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
- WebSocket server on `:7420/ws` (protocol v0).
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

## Dependencies (add as each feature lands, with a reason)
- `windows` (Microsoft's crate) for GSMTC, Core Audio, power.
- `tokio` + `tokio-tungstenite` for WebSocket; `serde`/`serde_json`/`toml` for messages and config.
- `nvml-wrapper` for GPU stats.

Nothing was added for installing, the task definition and the log: the standard
library covers all three, and `schtasks.exe` comes with Windows. The crate still
builds anywhere; Windows-only code goes behind `#[cfg(windows)]`, and the
definition and log tests are not Windows-only.
