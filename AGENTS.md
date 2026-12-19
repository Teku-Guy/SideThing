# Working on Side Thing (for humans and coding models)

This repo is built to be worked on one module at a time, often by local models with small context windows.

## Rules
- Work inside one module folder per task. Each module has a `SPEC.md` (or README) that says what it owns, what it must not do, and how to test it.
- Every message between modules is defined in [`protocol/PROTOCOL.md`](protocol/PROTOCOL.md) and [`protocol/messages.schema.json`](protocol/messages.schema.json). Change the protocol first, in its own commit, then the modules.
- Do not add a dependency without a line in the module's SPEC saying why.
- Memory budgets are hard limits: device core under 60 MB RSS, device UI one Chromium tab, agent under 15 MB idle on Windows. Measure before and after.
- Anything marked `(guess)` in docs has not been checked on real hardware. Verify it, then remove the marker.

## Commands
- Device core tests: `cd device/core && python3 -m unittest discover -s tests`
- Agent build: `cd agent && cargo build` (Windows-only features are behind `cfg(windows)`)

## Machines
- **Car Thing**: Amlogic S905D2, 512 MB RAM, 800x480 touch, dial + 4 buttons + settings button. Debian 11 kiosk image.
- **Desktop rig**: Windows 11, NVIDIA GPUs. Car Thing plugs in here over USB. Runs Basalt (Prometheus metrics; URL in `config/local.toml`).
- **Laptop rig**: Windows 11, NVIDIA GPU, wired Ethernet (for Wake-on-LAN). Runs Strata. Reachable over LAN or VPN.
