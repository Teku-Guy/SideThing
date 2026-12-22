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

You do not need Rust. All commands are for PowerShell.

1. Open the [releases page](https://github.com/Teku-Guy/SideThing/releases) and pick the newest release whose tag starts with `agent-v`. From it, download `side-agent.exe`, `side-agent-setup.exe` and `SHA256SUMS.txt` into one folder, and open PowerShell there. If there is no such release yet, build from source (below) instead.
2. Check the downloads. This must print `OK` for both programs. If it prints `MISMATCH`, delete the files and download them again:
   ```powershell
   Get-Content SHA256SUMS.txt | ForEach-Object { $hash, $file = $_ -split '\s+\*?', 2; if ((Get-FileHash -Algorithm SHA256 $file).Hash -eq $hash) { "OK $file" } else { "MISMATCH $file" } }
   ```
3. Copy both programs to a folder that stays put. The task runs them from there:
   ```powershell
   $folder = "$env:LOCALAPPDATA\side-agent"
   mkdir -Force $folder
   copy side-agent.exe, side-agent-setup.exe $folder
   cd $folder
   ```
4. Install. The agent starts now and each time you sign in:
   ```powershell
   .\side-agent-setup.exe install
   ```
5. Check that it runs. This shows one process, and the log has a line saying it started:
   ```powershell
   Get-Process side-agent
   Get-Content .\agent.log
   ```

The programs are not code-signed. Windows SmartScreen may say it does not recognise them, and an antivirus may flag or block them, most likely at the install step, which registers a task that starts at sign-in. The checksum in step 2 is how you know the files are the ones this repository built; if your antivirus still blocks them, allow them there or build from source.

To update, run `.\side-agent-setup.exe uninstall` in that folder, copy the new files over, and install again. To remove the agent, uninstall and delete the folder.

If Windows answers "Access is denied", run the command once from an administrator prompt of the same Windows account.

### Building the agent from source

You need [Git](https://git-scm.com/downloads/win), Rust through [rustup](https://rustup.rs), and the Visual Studio C++ Build Tools, which rustup offers to install.

```powershell
git clone https://github.com/Teku-Guy/SideThing
cd SideThing
cargo build --release --locked -p sidething-agent
```

The two programs are then in `target\release`. Carry on from step 3 above, copying them from there.

### Publishing an agent release (owner)

Set the version in `agent/Cargo.toml`, run `cargo build -p sidething-agent` so `Cargo.lock` picks it up, commit both files and merge them. Then tag the merged commit `agent-v<version>` (for example `agent-v0.1.0`) and push the tag. The [Agent release](.github/workflows/agent-release.yml) workflow builds both programs for Windows x64 and publishes them with `SHA256SUMS.txt`; it stops if the tag and the version differ. Running the workflow by hand from the Actions tab is a dry run: it builds and keeps the files as a workflow artifact, and publishes nothing.

If a run fails and you run it again, first delete the release for that tag if there is one, including a draft a failed run left behind: the workflow does not overwrite a release.

## Notes
- Side Thing is an independent project and is not affiliated with or endorsed by Spotify. "Car Thing" is Spotify's product name.
- The app is MIT licensed. The firmware image layer under `image/` will be GPL-3.0, because it builds on Nocturne.
