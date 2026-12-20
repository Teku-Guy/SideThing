# Flash the Car Thing and run hello world

Nothing here has been run on this project's device yet. Steps marked (guess) need checking.

1. Install Python 3 and clone https://github.com/thinglabsoss/superbird-tool. On Windows, install the `libusbK` driver for `GX-CHIP` with Zadig.
2. Unplug the Car Thing, hold buttons 1 and 4, plug it straight into the PC (no hub). Screen stays black. `python3 superbird_tool.py --find_device` should show `USB Mode`.
3. Back up the whole device first: `python3 superbird_tool.py --dump_device` (guess: check `--help`).
4. Download the landscape release of https://github.com/bishopdynamics/superbird-debian-kiosk, then `--burn_mode` and `--restore_device <image folder>`.
5. Networking: the Car Thing talks to the desktop over a USB network link, no Pi needed. Note which driver Windows uses (RNDIS or CDC-NCM) and the static addresses that work, in the git-ignored `AGENTS.local.md` (ticket #2). Our own image will use CDC-NCM.
6. SSH in (`superbird` / `superbird`, port 2022 through the Pi). Run `sudo evtest` and record what the dial and every button send in [input-map.md](input-map.md).
7. Copy `device/ui/` to `/home/superbird/sidething/ui` and `device/core/` to `/home/superbird/sidething/core`.
8. Install the unit: `sudo cp device/system/sidething-core.service /etc/systemd/system/ && sudo systemctl enable --now sidething-core`.
9. Point the kiosk at `http://localhost:8765/` (guess: setting name in the kiosk WebUI or config file).
