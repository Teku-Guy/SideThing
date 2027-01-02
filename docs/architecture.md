# Architecture

The Car Thing is the hub and works alone. Agents on the desktop and laptop add PC features when those PCs are on. If an agent is offline, what needs it steps aside and nothing else breaks.

This page shows the whole design. The "State" column below says what exists. "Branch" means the [`feat/frontend-ui`](https://github.com/Teku-Guy/SideThing/tree/feat/frontend-ui) branch, which is not merged into `main` yet. In the diagram, the phone, the laptop agent, stats, actions, power and Wake-on-LAN are planned.

```
            Bluetooth (ANCS notifications, PAN tethering)
   iPhone  <-------------------------------------------+
                                                       |
                                          +------------+-------------+
                                          |   Car Thing (Debian)     |
                                          |  device/ui  (Chromium)   |
                                          |      ^  ws://localhost   |
                                          |      v  :8765            |
                                          |  device-core (Rust)      |
                                          +------------+-------------+
                                                       | USB network link
                                                       | ws://<desktop>:7420
                                          +------------v-------------+       LAN / VPN
                                          |  Desktop agent (Rust)    |<----------------------+
                                          |  media, stats, actions,  |                       |
                                          |  power, Wake-on-LAN      |     +-----------------+------+
                                          +--------------------------+     |  Laptop agent (Rust)   |
                                                                           |  stats, actions, power |
                                                                           +------------------------+
```

## Who owns what
| Concern | Owner | Notes | State |
| --- | --- | --- | --- |
| Screens, tiles, buddies | UI: `device/ui` today, `ui` on the branch | Renders state; never talks to agents directly | First version on `main`, the new front end on the branch |
| Pomodoro | device/core, and the new front end for now | The core runs a fixed list of blocks. The new front end runs its own timer for now: an open-ended loop with lengths set on the device | Core timer on `main`, the new timer on the branch |
| Link to the PCs, pairing | device/core and agent | Token proved by both sides on every link | `main` |
| Time of day | device/core | The device keeps no time without power, so a linked PC gives it, and the last known time is saved | Set at login on `main`, kept in step and saved on the branch |
| PC media (Spotify, YouTube and other players), cover art, PC volume | agent | Windows media sessions and Core Audio. No player's own service is used | Branch |
| Dial and buttons | UI for now, device/core later | They reach the page as key and wheel events | `main` |
| Voice, routing between PCs | device/core | | Planned |
| Spotify now playing on other devices | device/core | Spotify Web API; needs internet | Planned |
| CPU/GPU/RAM, power, temps | agent | NVML for the NVIDIA GPUs | Screen built on sample data, agent planned |
| Engine stats (llama.cpp, Basalt, Strata) | agent plugins | Loaded model read live: models change often | Screen built on sample data, agent planned |
| Actions (launch, hotkey, macro, script) | agent | Defined in config | Screen built on sample data, agent planned |
| Wake another PC | agent on a different PC | Magic packet on the wired LAN | Planned |
| Settings for decks, actions and PCs | companion | Writes config; agent reloads it | Planned. Settings for the screen itself are in the new front end |

## Ports
- `8765` device core WebSocket for the UI (localhost only)
- `7420` agent WebSocket (Desktop: USB link; Laptop: LAN/VPN, Desktop relays)
