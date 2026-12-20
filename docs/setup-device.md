# Flash the Car Thing and run hello world

Nothing here has been run on this project's device yet. Steps marked (guess) need checking,
and that is nearly all of the doc. A person does every step by hand. No agent or script does
any of it (`AGENTS.md`: "Flashing is done by a human, never by a coding agent").

**Steps 6 and 7 are blocked today.** Step 6 writes the `env` and `bootloader` partitions.
Step 7 does the same: `--restore_device` writes env first and tries the `bootloader`
partition last
([superbird_tool.py#L379-L406](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L379-L406)).
Brick-safety rule 2 in `AGENTS.md` bans that today: "Never write the bootloader or env
partitions. Flash only boot, system and data, only with superbird-tool or flashthing." So
steps 6 and 7 wait until the owner changes that rule. This doc does not change the rule and
does not assume it has changed. Step 5 writes `logo`, which is not in rule 2's allow list
either; the owner should rule on that too.

**Nocturne and Terbium are not part of this procedure.** They write the eMMC boot hardware
partitions (`boot0` and `boot1`), and this tool's backup command never names either one:
`--dump_device` dumps `bootloader`, `env`, the standard, system and userdata partitions
([superbird_tool.py#L342-L356](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L342-L356)).
So the backups below are not a proven way back from a Nocturne flash. There is no tested
way back from it yet. See issue #29
(<https://github.com/Teku-Guy/SideThing/issues/29>).

The plan: prove the way back before writing anything new. Steps 1 to 8. Then, and only
then, the device is ready for a new image (step 7) and the setup steps after it (steps 9
to 13).

## Part 1: prove the way back first

1. Set up the tool. (guess)
   - Install Python 3, libusb and pyamlboot from the GitHub master branch; the pip package
     is too old
     ([Readme.md#L61-L67](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L61-L67)).
   - Clone the tool and pin the commit this doc was written against. Every command and
     line link below is from this commit; a newer checkout may not match.
     ```bash
     git clone https://github.com/ThingLabsOSS/superbird-tool
     cd superbird-tool
     git checkout da05fb49f7ebb2d0aebff128d3e197fd087d1709
     ```
   - On Linux you may need a udev rule for USB access
     ([Readme.md#L85-L101](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L85-L101)).
     On macOS install libusb from Homebrew
     ([Readme.md#L69-L83](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L69-L83)).
   - Windows first. The tool's own Readme says: "Tested on `x86_64`, but it seems really
     difficult to get this working consistently on Windows. I recommend Linux or macOS."
     ([Readme.md#L105](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L105)).
     Prefer a Linux or macOS machine for all of this. If you must use Windows: set up a
     virtual environment and install pyusb and pyamlboot
     ([Readme.md#L107-L113](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L107-L113)),
     then install the `libusbK` driver for the `GX-CHIP` device with Zadig
     ([Readme.md#L115-L119](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L115-L119)),
     and use WinUSB instead if `--find_device` or `--burn_mode` fail
     ([Readme.md#L121](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L121)).
     On Windows type `python`, not `python3`
     ([Readme.md#L125](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L125)).

2. Check USB recovery mode. (guess)
   - Unplug the Car Thing. Hold buttons 1 and 4 and plug it straight into the PC, no hub.
     The screen stays black. That is USB Mode
     ([Readme.md#L197-L205](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L197-L205)).
   - Run `python3 superbird_tool.py --find_device`. It finds the device and shows its boot
     mode ([superbird_tool.py#L512](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L512)).
     It should report the device in USB Mode.
   - Not found? Try other cables and other ports. The Readme says the Car Thing "has a
     slight hardware flaw that makes it very picky about what USB cables and ports
     actually work"
     ([Readme.md#L284-L285](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L284-L285)).
   - Still not found: stop here. Nothing has been written to the device; it is exactly as
     you found it.

3. Back up twice, into two new folders. (guess)
   - Warning first: the dump command deletes the folder it is given, if it exists. The
     tool runs `shutil.rmtree` on it before writing
     ([superbird_tool.py#L342-L347](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L342-L347)).
     Use two folder names that do not exist yet. The tool creates them.
   - `python3 superbird_tool.py --dump_device backup-1` — then wait for "device dump
     complete" ([superbird_tool.py#L356](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L356)).
     The dump and restore commands enter USB Burn Mode themselves
     ([superbird_tool.py#L183-L191](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L183-L191)).
     This is slow: the Readme measured about 110 minutes for all partitions on the slow
     path, and says the default path is faster
     ([Readme.md#L44-L52](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L44-L52)).
   - Then the second copy: `python3 superbird_tool.py --dump_device backup-2`.
   - Each folder should hold the same names: `bootloader.dump`, `env.dump`, `env.txt`,
     `fip_a`, `fip_b`, `logo`, `dtbo_a`, `dtbo_b`, `vbmeta_a`, `vbmeta_b`, `boot_a`,
     `boot_b` and `misc` as `.dump`, `system_a` and `system_b` as `.ext2`, and `data` and
     `settings` as `.ext4`
     ([superbird_tool.py#L37-L57](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L37-L57),
     [#L348-L355](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L348-L355)).
   - Compare the two dumps by file hash. From the folder that holds `backup-1` and
     `backup-2`, in PowerShell:
     ```powershell
     $one = Get-ChildItem -File .\backup-1 | Sort-Object Name | ForEach-Object { "{0} {1}" -f $_.Name, (Get-FileHash $_.FullName).Hash }
     $two = Get-ChildItem -File .\backup-2 | Sort-Object Name | ForEach-Object { "{0} {1}" -f $_.Name, (Get-FileHash $_.FullName).Hash }
     Compare-Object $one $two
     ```
     No output means the two dumps match. Hashing several gigabytes takes a while. (guess)
   - Any difference: stop. Do not go on until a person knows why.
   - If only `data` or `settings` differs: that still needs a look by a person. It is not
     automatically fine.

4. Keep copies. (guess)
   - Copy both folders to storage that is not on this PC. A backup on the PC that does the
     flashing is not a backup.
   - Never put a dump in this repo or any repo. `AGENTS.md` rule 1: take a full dump
     before the first flash, and keep it out of the repo.
   - Note what the dump really is: it saves what is on the device now. That may not be
     factory Spotify firmware. If the device is already custom, the dumps restore the
     custom state, not factory. So keep a stock image as a second way back too. The owner
     still has to pick and verify one; no source has been checked here, so this doc links
     none.

5. Test one harmless write. (guess)
   - Put the device back in USB Mode (unplug, hold buttons 1 and 4, plug in).
   - Rewrite one small partition with the bytes it already holds:
     `python3 superbird_tool.py --restore_partition logo backup-1/logo.dump`
     ([superbird_tool.py#L538-L539](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L538-L539),
     handler
     [#L335-L339](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L335-L339)).
     This writes the boot logo only. It is outside rule 2's allow list, so it waits for
     the owner's call with steps 6 and 7.
   - Unplug, then plug in without holding any button. The device should boot with its
     logo, same as before.
   - If it does not boot: go to step 8.

6. Test the full way back. Do not run until the owner changes rule 2 (see the note at the
   top). (guess)
   - Put the device in USB Mode and run `python3 superbird_tool.py --restore_device backup-1`
     ([superbird_tool.py#L536-L537](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L536-L537)).
   - What this writes, in order
     ([superbird_tool.py#L359-L406](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L359-L406)):
     1. env, first of everything: the folder's `env.txt`, then `env save`
        ([#L379-L380](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L379-L380)).
     2. `fip_a`, `fip_b`, `logo`, `dtbo_a`, `dtbo_b`, `vbmeta_a`, `vbmeta_b`, `boot_a`,
        `boot_b`, `misc`
        ([#L37-L48](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L37-L48),
        [#L382-L383](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L382-L383)).
     3. `system_a` and `system_b`
        ([#L49-L52](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L49-L52)).
     4. `data` and `settings`, which the dump carries
        ([#L385-L400](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L385-L400)).
     5. the `bootloader` partition, last
        ([#L402-L404](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L402-L404)).
   - So this step writes env and the bootloader. Say it plainly: this step carries some
     risk. No write to a boot chain is risk-free, and a failed write to either one is the
     exact failure a backup cannot undo.
   - Do it before any new image anyway, because the thing being proven is the way back.
     If it breaks, it breaks while the device still holds only what it held at the start,
     with two verified dumps in hand and nothing new in the picture to confuse the
     forensics.
   - Watch the output. If the bootloader write fails, the tool only prints "Flashing
     bootloader failed. If you encounter any issues, try flashing again." and finishes the
     run anyway
     ([#L402-L406](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L402-L406)).
     That message means the run did not do its job.
   - When it prints "Device restore complete. Replug your Car Thing to start using it."
     ([#L408](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L408)),
     replug without holding any button and check the device works as before.
   - A flash that fails partway can be retried: the Readme says run the command again with
     `--slow_burn` before the restore flag, or `--slower_burn` if that also fails
     ([Readme.md#L279](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L279)).
   - Only when this step has passed on a real device is the way back proven.

7. Only then flash the Debian image. Do not run until the owner changes rule 2 (same note;
   `--restore_device` writes env and tries the bootloader, exactly as in step 6). (guess)
   - Download the landscape release of <https://github.com/bishopdynamics/superbird-debian-kiosk>.
   - With the device in USB Mode: `python3 superbird_tool.py --burn_mode`, then
     `python3 superbird_tool.py --restore_device <image folder>` (the kiosk release ships
     the folder this wants).
   - Do not run `fastboot` here or anywhere in this doc. This procedure never uses it.

8. If something breaks. (guess)
   - Go back to step 2: unplug, hold buttons 1 and 4, plug in, `--find_device`. Then run
     step 6 with `backup-1`. If that fails, retry with `backup-2`.
   - What this cannot fix: hardware faults, and a USB recovery mode that no longer
     connects. If `--find_device` never finds the device again, no software step left in
     this doc can help; the dumps and this procedure only cover writes that left the
     device still reachable.

## Part 2: set up hello world

Only after the way back is proven (step 6) and the device runs the Debian image (step 7).

9. Networking: the Car Thing talks to the desktop over a USB network link, no Pi needed. Note which driver Windows uses (RNDIS or CDC-NCM) and the static addresses that work, in the git-ignored `AGENTS.local.md` (ticket #2). Our own image will use CDC-NCM.
10. SSH in (`superbird` / `superbird`, port 2022 through the Pi). Run `sudo evtest` and record what the dial and every button send in [input-map.md](input-map.md).
11. Copy `device/ui/` to `/home/superbird/sidething/ui` and `device/core/` to `/home/superbird/sidething/core`.
12. Install the unit: `sudo cp device/system/sidething-core.service /etc/systemd/system/ && sudo systemctl enable --now sidething-core`.
13. Point the kiosk at `http://localhost:8765/` (guess: setting name in the kiosk WebUI or config file).
