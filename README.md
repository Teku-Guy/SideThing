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

## Installing the agent on a fresh Windows PC

From the repo root:

```
cargo build --release -p sidething-agent
```

The programs are built into `target\release` at the repo root, not under
`agent`. Copy `sidething-agent.exe` and `sidething-agentw.exe` from there into
a folder that will stay put — `%LOCALAPPDATA%\sidething-agent` is a good one.
Both have to go in it: the task runs the windowless one, and `install`
registers the copy sitting next to the one you typed at.

From that folder:

```
sidething-agent.exe install    # registers "Side Thing agent" at sign-in, and starts it
sidething-agent.exe version    # what this program is
```

Check it is running with `tasklist /FI "IMAGENAME eq sidething-agentw.exe"`, or
find "Side Thing agent" in Task Scheduler. What it writes down goes to
`%LOCALAPPDATA%\sidething-agent\agent.log`, capped at 256 KB with one older file
(`agent.log.old`) behind it.

To update an installed agent: run `uninstall`, copy the new files over, and run
`install` again.

To take it out again, `sidething-agent.exe uninstall`: it stops the running copy
and removes the task, and does no harm when nothing was installed. If Windows
answers "Access is denied", run that command once from an elevated prompt — the
agent itself runs with normal rights. The task follows whichever Windows
account runs `install`, so an elevated prompt has to belong to that same
account.

## Notes
- Side Thing is an independent project and is not affiliated with or endorsed by Spotify. "Car Thing" is Spotify's product name.
- The app is MIT licensed. The firmware image layer under `image/` will be GPL-3.0, because it builds on Nocturne.
