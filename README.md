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

You need [Git](https://git-scm.com/downloads/win), Rust through [rustup](https://rustup.rs), and the Visual Studio C++ Build Tools, which rustup offers to install. All commands are for PowerShell.

1. Build the two programs:
   ```powershell
   git clone https://github.com/Teku-Guy/SideThing
   cd SideThing
   cargo build --release -p sidething-agent
   ```
2. Copy both to a folder that stays put. The task runs them from there:
   ```powershell
   $folder = "$env:LOCALAPPDATA\sidething-agent"
   mkdir -Force $folder
   copy target\release\sidething-agent.exe, target\release\sidething-agentw.exe $folder
   cd $folder
   ```
3. Install. The agent starts now and each time you sign in:
   ```powershell
   .\sidething-agent.exe install
   ```
4. Check that it runs. This shows one process, and the log has a line saying it started:
   ```powershell
   Get-Process sidething-agentw
   Get-Content .\agent.log
   ```

To update, run `.\sidething-agent.exe uninstall` in that folder, copy the new files over, and install again. To remove the agent, uninstall and delete the folder.

If Windows answers "Access is denied", run the command once from an administrator prompt of the same Windows account.

## Notes
- Side Thing is an independent project and is not affiliated with or endorsed by Spotify. "Car Thing" is Spotify's product name.
- The app is MIT licensed. The firmware image layer under `image/` will be GPL-3.0, because it builds on Nocturne.
