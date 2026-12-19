# Architecture

The Car Thing is the hub and works alone. Agents on the desktop and laptop add PC features when those PCs are on. If an agent is offline, its tiles grey out and nothing else breaks.

```
            Bluetooth (ANCS notifications, PAN tethering)
   iPhone  <-------------------------------------------+
                                                       |
                                          +------------+-------------+
                                          |   Car Thing (Debian)     |
                                          |  device/ui  (Chromium)   |
                                          |      ^  ws://localhost   |
                                          |      v  :8765            |
                                          |  device/core (Python)    |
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
| Concern | Owner | Notes |
| --- | --- | --- |
| Screens, tiles, companion animation | device/ui | Renders state; never talks to agents directly |
| Input (dial, buttons), Pomodoro, voice, routing | device/core | Single source of truth for device state |
| Spotify now playing (all devices) | device/core | Spotify Web API; needs internet |
| PC media (YouTube etc.), per-app volume | agent | Windows media sessions (GSMTC) and audio APIs |
| CPU/GPU/RAM, power, temps | agent | NVML for the NVIDIA GPUs |
| Engine stats (llama.cpp, Basalt, Strata) | agent plugins | Loaded model read live: models change often |
| Actions (launch, hotkey, macro, script) | agent | Defined in config, edited in companion |
| Wake another PC | agent on a different PC | Magic packet on the wired LAN |
| Settings UI | companion | Writes config; agent reloads it |

## Ports (proposal)
- `8765` device core WebSocket for the UI (localhost only)
- `7420` agent WebSocket (Desktop: USB link; Laptop: LAN/VPN, Desktop relays)
