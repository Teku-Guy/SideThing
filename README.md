# Side Thing

Custom software for the Spotify Car Thing: a desk companion and programmable control deck (think a cheaper Stream Deck with a dial) with a little animated companion on screen.

The Car Thing runs on its own. Small agents on your PCs add PC features while those PCs are on.

| Folder | What it is | Language | Runs on |
| --- | --- | --- | --- |
| [`device/core`](device/core) | Hub: dial and buttons, Pomodoro, screen sleep, talks to agents. Python hello world for now; replaced by the Rust `device-core` in #28 | Python 3 → Rust | Car Thing |
| [`device/ui`](device/ui) | The screen: decks, now playing, stats, companion | HTML/CSS/JS | Car Thing (Chromium kiosk) |
| [`agent`](agent) | Headless tray agent: media sessions, stats, actions, power | Rust | Desktop and laptop (Windows 11) |
| [`companion`](companion) | Settings app: decks, actions, buttons, rigs | Rust + Slint | Windows, opened on demand |
| [`plugins/engines`](plugins/engines) | Stats readers for llama.cpp, Basalt, Strata | Rust (in agent) | Agent |
| [`protocol`](protocol) | Every message between the pieces | JSON over WebSocket | All |
| [`assets/companion`](assets/companion) | Companion sprite sheets per state | WebP / PNG | Device UI |

Start with [docs/architecture.md](docs/architecture.md), then [docs/setup-device.md](docs/setup-device.md) to flash the Car Thing and run hello world.

Working on this with a coding model? Read [AGENTS.md](AGENTS.md) first.

## Notes
- Side Thing is an independent project and is not affiliated with or endorsed by Spotify. "Car Thing" is Spotify's product name.
- The app is MIT licensed. The firmware image layer under `image/` will be GPL-3.0, because it builds on Nocturne.
