# Side Thing

Custom software for the Spotify Car Thing. It is being built to turn the retired device into a desk companion: now playing, a Pomodoro timer, PC stats and a programmable control deck, driven by its touch screen, dial and buttons, with a small animated buddy on screen.

![Illustration of a Car Thing showing Side Thing's now playing screen](docs/img/overview/hero.webp)

*An illustrated device around a real screenshot. The screenshots on this page are the real UI on sample data: the track, the readings and the tiles are made up.*

## Why

The Car Thing is a good piece of hardware: a 4" touch screen, a dial, physical buttons and a quad-core Arm chip with 512 MB of memory. Without its original service it does nothing by itself, and replacement software usually needs an app running on a PC. Side Thing is designed to run on the device itself, so things like the timer keep working with the PC asleep. A small agent on a Windows PC adds the PC features while that PC is on.

## Screens

![Now playing, Pomodoro, Stats and Deck](docs/img/overview/screens.webp)

The dial, the four top buttons and touch all work the same screens. The UI comes in eight looks, each with a dark and a light mode:

![The eight looks](docs/img/overview/looks.webp)

Thirteen buddies, in three versions each, react to what is going on: music, a running timer, a busy model, a hot GPU (the last two on sample data for now).

![All 39 buddies](docs/img/overview/buddies.webp)

This one was captured on the Car Thing itself, with sample music and the volume panel open:

<img src="docs/img/overview/on-device.webp" alt="The Aurora look on the Car Thing with the volume panel open at 55%" width="480">

There is also an always-on display, a home for the buddy, a settings page, and a screen for when the PC is asleep:

![Timer setup, a break, light mode, the buddy's home, the always-on display, PC asleep and settings](docs/img/overview/moments.webp)

More images, in full size, and a longer write-up are in [`docs/portfolio`](docs/portfolio).

## Where it stands

Side Thing is in development and has no finished release. The new front end and the media link are on the [`feat/frontend-ui`](https://github.com/Teku-Guy/SideThing/tree/feat/frontend-ui/ui) branch and are not merged into `main` yet. While they are being developed, the PC serves them to the device over USB.

| Part | State |
| --- | --- |
| Device core in Rust: serves the UI, runs a Pomodoro | On `main`, run on the device |
| Pairing and the link between the device and a PC | On `main`, tried on the device |
| New front end: eight looks, buddies, settings, timer with presets, countdown and stopwatch | On `feat/frontend-ui`, shown on the device |
| Now playing from Windows, with cover art, and the PC's volume on the dial | On `feat/frontend-ui`, tried on the device. Seeking in a real player is not tested yet |
| PC stats, AI engine stats and deck actions | The screens are built and show sample data. The agent does not send these yet |
| Our own Yocto image | Open pull requests. Our image has not been flashed yet; development runs on a community Debian image |
| Phone, voice, companion app | Planned |

## How it works

```
Car Thing                                       Windows PC
+-------------------------------+               +--------------------------+
| UI (Chromium, 800x480)        |               | Agent (Rust)             |
|   |  WebSocket, same device   |   USB link    |   Windows media sessions |
| Device core (Rust)            |<------------->|   PC volume              |
|   timer, pairing, routing     |   WebSocket   |   stats, actions (later) |
+-------------------------------+               +--------------------------+
```

- **Every message is specified first**, in [`protocol/PROTOCOL.md`](protocol/PROTOCOL.md) with a JSON schema, and the core and the agent share one Rust crate for it.
- **A PC has to be paired.** Pairing is opened on the PC and confirmed with a physical press on the device. Both sides then prove they hold the token on every connection.
- **Memory is a budget.** In a one-minute test on the device on 2026-12-22, before the PC link was added, the core used about 1 MB. Its limit is 15 MB. The agent's measurements are in [`docs/agent-footprint.md`](docs/agent-footprint.md).
- **Flashing has to be reversible.** The [brick-safety rules](AGENTS.md#brick-safety-hard-rules) ask for two matching backups before the first flash, and only a person flashes.

## What is in the repo

| Folder | What it is | Language | Runs on |
| --- | --- | --- | --- |
| [`device/core`](device/core) | Hub: serves the UI, runs the Pomodoro, pairs with and links to agents. Later the dial and buttons, and screen sleep | Rust | Car Thing |
| [`device/ui`](device/ui) | The first version of the screen, until `ui` replaces it | HTML/CSS/JS | Car Thing (Chromium kiosk) |
| [`ui`](https://github.com/Teku-Guy/SideThing/tree/feat/frontend-ui/ui) | The new front end, on `feat/frontend-ui` | React, TypeScript, Tailwind CSS | Car Thing (Chromium kiosk) |
| [`agent`](agent) | Background agent: pairing and the device link. Later media, stats, actions, power | Rust | Windows 11 |
| [`companion`](companion) | Planned settings app: decks, actions, buttons, rigs | Rust + Slint | Windows, opened on demand |
| [`plugins/engines`](plugins/engines) | Planned stats readers for llama.cpp, Basalt, Strata | Rust (in agent) | Agent |
| [`protocol`](protocol) | Every message between the pieces | JSON over WebSocket | All |
| [`assets/companion`](assets/companion) | Early notes on a sprite companion. The buddies are now drawn in code in the new front end | Notes | None |

Start with [docs/architecture.md](docs/architecture.md), then [docs/roadmap.md](docs/roadmap.md) for what is next and [docs/setup-device.md](docs/setup-device.md) for backing up and flashing the Car Thing.

## Try the UI without a device

The new front end runs in a desktop browser on sample data. You need [Node.js](https://nodejs.org) 22.12 or newer.

```
git clone -b feat/frontend-ui https://github.com/Teku-Guy/SideThing
cd SideThing/ui
npm install
npm run dev
```

Open `http://localhost:5199/`. The mouse wheel turns the dial, Enter presses it (hold for Settings), and keys 1 to 4 are the top buttons. Add `?look=vinyl` or `?screen=pomodoro` to the address to start somewhere else.

## How it is built

The project is planned as specs and small tickets, and coding agents, both Claude and local models, write much of the code. The rules they work under, including what they may never do to the device, are in [AGENTS.md](AGENTS.md). Read it first if you work on this with a coding model.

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
