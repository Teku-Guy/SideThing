> **Scaffold only.** This Python hello world is replaced by the Rust `device-core` crate in #28 (v1 spec #13). The limits below were for Python; the Rust core's limit is 15 MB.

# device/core spec

The hub on the Car Thing. Python 3.9+ (Debian 11 ships 3.9), one process, asyncio. CI tests it on 3.9 to 3.13.

## Owns
- Reading the dial, buttons and touch from `/dev/input` (evdev) and turning them into `input.event` messages.
- Device state: current screen, deck profile, Pomodoro, companion mood.
- Serving `device/ui` as static files and the UI WebSocket at `:8765/ws`.
- Client connections to agents (`ws://<host>:7420/ws`), with reconnect and backoff.
- Spotify Web API (later), Bluetooth (later), voice (later).

## Must not
- Render anything (that is the UI's job).
- Block the event loop: all I/O async.
- Exceed 60 MB RSS.

## Dependencies
- `aiohttp` (Debian package `python3-aiohttp`): HTTP + WebSocket server and client in one library.
- `evdev` (Debian package `python3-evdev`): input devices. Optional at import so tests run on any machine.

## Layout
- `sidething/protocol.py`: envelope helpers, matches `protocol/PROTOCOL.md`.
- `sidething/pomodoro.py`: pure Pomodoro state machine, no I/O.
- `sidething/main.py`: wiring (server, input, agents).
- `tests/`: `python3 -m unittest discover -s tests`.
