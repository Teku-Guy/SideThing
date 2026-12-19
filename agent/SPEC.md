# agent spec

Headless Rust program on each Windows PC (desktop, laptop). Starts with Windows, shows a tray icon, has no window.

## Owns
- WebSocket server on `:7420/ws` (protocol v0).
- Media: Windows media sessions (GSMTC, `Windows.Media.Control`) for title, timeline, play/pause, skip, seek. Per-app volume via Core Audio.
- Stats: CPU/RAM (Win32), GPUs via NVML (all rigs are NVIDIA), CPU package power (may need elevation, guess).
- Engines: plugins in `src/engines/` poll llama.cpp `/metrics` + `/health`, Basalt `:<basalt-port>/metrics?format=prometheus`, Strata (endpoint TBD). Read the loaded model live every poll.
- Actions: launch, hotkey, multi-action, script, from `config/*.toml`. Reload the file when it changes.
- Power: sleep, shutdown, and Wake-on-LAN packets for the other rig.
- Desktop only: relay Laptop agent messages to device core.

## Must not
- Use a browser engine or a managed runtime.
- Exceed 15 MB working set idle (measure in Task Manager, details tab).
- Run scripts that are not in config.

## Dependencies (add as each feature lands, with a reason)
- `windows` (Microsoft's crate) for GSMTC, Core Audio, power.
- `tokio` + `tokio-tungstenite` for WebSocket; `serde`/`serde_json`/`toml` for messages and config.
- `nvml-wrapper` for GPU stats.

The scaffold has no dependencies yet so it builds anywhere; Windows-only code goes behind `#[cfg(windows)]`.
