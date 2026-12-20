# Flash the Car Thing and run hello world

Nothing here has been run on this project's device yet. Steps marked (guess) need checking, and that is nearly all of the doc.
A person does every step by hand (`AGENTS.md`: "Flashing is done by a human, never by a coding agent").

**Steps 7 and 8 are blocked today.** Both write the `env` and `bootloader` partitions, which brick-safety rule 2 in `AGENTS.md`
bans: "Never write the bootloader or env partitions. Flash only boot, system and data, only with superbird-tool or flashthing."
They wait for the owner to change that rule; this doc neither changes it nor assumes it has. Step 6 writes `logo`, also outside
rule 2's allow list, so the owner should rule on that too.

**A dump is not the whole way back.** Restoring a folder that holds a `bootloader.dump` does not stop at the user area: it also
attempts `boot0` and `boot1`, and `--dump_device` saves neither `reserved` nor `boot0` nor `boot1` ([research/nocturne-flash.md §2-3](research/nocturne-flash.md)).
Step 4 backs up those three; until it has run, steps 7 and 8 have no verified way back.

**Nocturne and Terbium stay out of this procedure.** Debian does not write `reserved`. Nocturne does, and `reserved` holds the
Amlogic partition table that every name-based command, including these restores, resolves partitions through, so a Nocturne
flash probably breaks the way back documented here ([research/nocturne-flash.md §1 and §4](research/nocturne-flash.md)).
No tested way back from a Nocturne flash exists yet (issue #29).

The plan: prove the way back first (steps 1 to 7), then flash an image (step 8), then set up hello world (steps 10 to 14).

## Part 1: prove the way back first

1. Set up the tool. (guess)
   - Install Python 3, libusb and pyamlboot from the GitHub master branch; the pip package is too old ([Readme.md#L61-L67](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L61-L67)).
   - Clone the tool and pin the commit this doc was written against. Every command and line link below is from this commit; a
     newer checkout may not match.
     ```bash
     git clone https://github.com/ThingLabsOSS/superbird-tool
     cd superbird-tool
     git checkout da05fb49f7ebb2d0aebff128d3e197fd087d1709
     ```
   - Linux may need a udev rule for USB access, macOS needs libusb from Homebrew ([Readme.md#L69-L101](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L69-L101)).
   - Prefer Linux or macOS: "Tested on `x86_64`, but it seems really difficult to get this working consistently on Windows. I
     recommend Linux or macOS." Its Windows setup — a venv with pyusb and pyamlboot, `libusbK` for the `GX-CHIP` device through
     Zadig, WinUSB if `--find_device` or `--burn_mode` fail, `python` rather than `python3` — is at ([Readme.md#L105-L125](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L105-L125)).

2. Check USB recovery mode. (guess)
   - Unplug the Car Thing. Hold buttons 1 and 4 and plug it straight into the PC, no hub. The screen stays black. That is USB
     Mode ([Readme.md#L197-L205](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L197-L205)).
   - `python3 superbird_tool.py --find_device` finds the device and shows its boot mode, and should report USB Mode ([superbird_tool.py#L512](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L512)).
   - Not found? The Car Thing "has a slight hardware flaw that makes it very picky about what USB cables and ports actually
     work", so try others ([Readme.md#L284-L285](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L284-L285)).
     Still not found: stop. Nothing has been written; the device is as you found it.

3. Back up twice, into two new folders. (guess)
   - Warning: the dump command runs `shutil.rmtree` on the folder it is given, so use two names that do not exist yet and let
     the tool create them ([superbird_tool.py#L342-L347](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L342-L347)).
   - `python3 superbird_tool.py --dump_device backup-1`, then wait for "device dump complete". Dump and restore enter USB Burn
     Mode themselves ([superbird_tool.py#L183-L191](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L183-L191)),
     and the wait is long: about 110 minutes for all partitions on the slow path, and the default path is faster ([Readme.md#L44-L52](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L44-L52)).
   - Then the second copy: `python3 superbird_tool.py --dump_device backup-2`.
   - Each folder should hold the same names: `bootloader.dump`, `env.dump`, `env.txt`, `logo`, `misc`, `fip_a`, `fip_b`,
     `dtbo_a`, `dtbo_b`, `vbmeta_a`, `vbmeta_b`, `boot_a` and `boot_b` as `.dump`, `system_a` and `system_b` as `.ext2`, and
     `data` and `settings` as `.ext4` ([superbird_tool.py#L37-L57](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L37-L57)).
   - A run that finishes is not proof: the tool ignores a failed `amlmmc` command, so errors can still end "complete"
     ([research/nocturne-flash.md](research/nocturne-flash.md)). The hashes are the proof. From the folder holding both backups:
     ```powershell
     $one = Get-ChildItem -File .\backup-1 | Sort-Object Name | ForEach-Object { "{0} {1}" -f $_.Name, (Get-FileHash $_.FullName).Hash }
     $two = Get-ChildItem -File .\backup-2 | Sort-Object Name | ForEach-Object { "{0} {1}" -f $_.Name, (Get-FileHash $_.FullName).Hash }
     Compare-Object $one $two
     ```
     No output means the two dumps match; hashing several gigabytes takes a while. (guess)
   - Any difference, even one only in `data` or `settings`: stop until a person knows why.

4. Save raw copies of `reserved`, `boot0` and `boot1`. Blocked; do not improvise it. (guess)
   - No command in the pinned tool reads them, and the tool refuses to read `reserved` ([research/nocturne-flash.md](research/nocturne-flash.md)).
   - This step waits for a small read-only script that is reviewed first, then run by the owner; this doc gives no commands for
     it on purpose. Store the copies with the dumps from step 5, out of any repo.

5. Keep copies. (guess)
   - Copy both dumps, their hashes and the step 4 copies to storage that is not on this PC; a backup on the PC that does the
     flashing is not a backup. Never put a dump in this repo or any repo (`AGENTS.md` rule 1).
   - A dump saves what is on the device now, which may not be factory Spotify firmware: if the device is already custom, the
     dumps restore the custom state, not factory. So keep a verified stock image as a second way back too; the owner still has
     to pick and check one, so this doc links none.

6. Test one harmless write. (guess)
   - Put the device back in USB Mode (step 2), then rewrite one small partition with the bytes it already holds:
     `python3 superbird_tool.py --restore_partition logo backup-1/logo.dump` ([superbird_tool.py#L335-L339, #L538-L539](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L335-L339)).
   - Unplug, then plug in without holding any button. It should boot with its logo, same as before. If it does not boot: step 9.

7. Test the full way back. Do not run until the owner changes rule 2 (note at the top). (guess)
   - In USB Mode, run `python3 superbird_tool.py --restore_device backup-1`. Use the tool's default transfer and add no
     `--slow_burn` or `--slower_burn`: nothing checked here shows those paths report failures any better. On the default path
     the bootloader file is truncated to 2 MiB, and whether that write reaches all three targets is a `(guess)` ([research/nocturne-flash.md §2](research/nocturne-flash.md)).
   - What it writes, in order: `env` first of everything, from the folder's `env.txt`; then `fip_a`, `fip_b`, `logo`, `dtbo_a`,
     `dtbo_b`, `vbmeta_a`, `vbmeta_b`, `boot_a`, `boot_b` and `misc`; then `system_a` and `system_b`; then `data` and `settings`
     if the folder carries them; and the `bootloader` partition last, and only if the folder holds a `bootloader.dump`. That
     last write attempts the user-area mirror **and** `boot0` and `boot1` ([research/nocturne-flash.md §2-3](research/nocturne-flash.md)).
   - This route leaves `reserved` alone, so step 4 is the only backup it has.
   - This step carries some risk; no write to a boot chain is risk-free. Do it before any new image anyway, because the thing
     being proven is the way back: if it breaks, it breaks while the device still holds only what it held at the start, with two
     verified dumps in hand and nothing new to confuse the forensics.
   - Here too a failed `amlmmc` command is swallowed, so the run can print "Device restore complete. Replug your Car Thing to
     start using it." after a write the device rejected. The `Flashing bootloader failed. If you encounter any issues, try
     flashing again.` message means the folder held no `bootloader.dump`, not that a write failed, so it never appears for a
     write the device rejected ([research/nocturne-flash.md §3](research/nocturne-flash.md)).
   - A bad bootloader write is not the unrecoverable case. Upstream documents that mask ROM USB mode comes up even after `boot0`
     and `boot1` are wiped — buttons 1+4 held at power-on, then `--burn_mode` — and that burn mode can rewrite `boot0` and
     `boot1` from stock images; upstream says it checked this by zeroing the eMMC user area and reflashing everything from USB.
     This project has run none of it ([research/nocturne-flash.md §4](research/nocturne-flash.md)).
   - When it prints "Device restore complete", replug without holding any button and check the device works as before. Only a
     pass here proves the way back.

8. Only then flash the Debian image. Do not run until the owner changes rule 2: `--restore_device` writes env and, with a
   `bootloader.dump` in the folder, the bootloader, exactly as in step 7. (guess)
   - Download the landscape release of <https://github.com/bishopdynamics/superbird-debian-kiosk>.
   - The kiosk README names `github.com/bishopdynamics/superbird-tool`, a different, older fork. This doc uses the ThingLabsOSS
     tool pinned in step 1, and pairing that tool with this image is untested `(guess)` ([research/nocturne-flash.md](research/nocturne-flash.md)).
   - In USB Mode: `python3 superbird_tool.py --burn_mode`, then `python3 superbird_tool.py --restore_device <image folder>` —
     the kiosk release ships the folder this wants. Its env is what boots Debian, so restore the kiosk folder whole ([research/nocturne-flash.md §3](research/nocturne-flash.md)).
   - Do not run `fastboot` here or anywhere in this doc.

9. If something breaks. (guess)
   - Go back to step 2, then run step 7 with `backup-1`. If that fails, retry with `backup-2`.
   - What this cannot fix: hardware faults, and a USB recovery mode that no longer connects. If `--find_device` never finds
     the device again, no software step left here can help; these dumps cover only writes that left the device reachable.

## Part 2: set up hello world

Only after the way back is proven (step 7) and the device runs the Debian image (step 8).

10. Networking: the Car Thing talks to the desktop over a USB network link, no Pi needed. Note which driver Windows uses (RNDIS or CDC-NCM) and the static addresses that work, in the git-ignored `AGENTS.local.md` (ticket #2). Our own image will use CDC-NCM.
11. SSH in (`superbird` / `superbird`, port 2022 through the Pi). Run `sudo evtest` and record what the dial and every button send in [input-map.md](input-map.md).
12. Copy `device/ui/` to `/home/superbird/sidething/ui` and `device/core/` to `/home/superbird/sidething/core`.
13. Install the unit: `sudo cp device/system/sidething-core.service /etc/systemd/system/ && sudo systemctl enable --now sidething-core`.
14. Point the kiosk at `http://localhost:8765/` (guess: setting name in the kiosk WebUI or config file).
