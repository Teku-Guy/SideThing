# Flash the Car Thing and run hello world

Steps 1 and 3 (the backup) have been done on this project's device, from Windows. Steps marked (guess) still need checking.
A person does every step by hand (`AGENTS.md`: "Flashing is done by a human, never by a coding agent").

The [brick-safety rules](../AGENTS.md#brick-safety-hard-rules) apply to everything here. Do the steps in order, and **stop and ask
if anything looks different from what a step says.** Why each step is there: [flash research](research/nocturne-flash.md).

- **Steps 1 to 4 do not flash anything.** The tool sends no storage write in them. The program it loads into the device's RAM
  might still save a few settings of its own (guess).
- **Nothing here writes the bootloader**, `boot0` or `boot1`. Steps 6 and 7 leave `bootloader.dump` out for that reason.
- **Nocturne and Terbium are not part of this.** Nocturne also overwrites `reserved`, which the backup does not save.
- **Never run `fastboot`.**

## Part 1: prove the way back first

The commands are for Windows PowerShell. On Linux or macOS, use `python3`, `superbird_tool.py` in place of `windows_fix.py`,
and the tool's own [setup notes](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L69-L101).
The tool's authors warn that Windows is hard to get working reliably
([Readme](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L103-L125)). On Windows the
tool alone kept failing while it loaded its helper program, so steps 2 and 3, and the small read at the start of steps 5 to 7, run it through
[`windows_fix.py`](../tools/superbird/windows_fix.py), which adds the waits Terbium's flashing engine uses and sends the
same requests and bytes. It only runs commands that read; every step that writes uses `superbird_tool.py` itself, which
has not been tried on Windows here (guess). Each writing step starts with a small read that loads the helper program.
The tool then skips loading it again, so the write itself goes through `superbird_tool.py` unchanged (guess).

1. **Set up the tool.**
   - Install [Git](https://git-scm.com/downloads/win) and [Python](https://www.python.org/downloads/windows/). The authors tested
     Python 3.10 and 3.11.
   - Get the tool, at the version this guide was written for:
     ```powershell
     git clone https://github.com/ThingLabsOSS/superbird-tool
     cd superbird-tool
     git checkout da05fb49f7ebb2d0aebff128d3e197fd087d1709
     python -m venv .venv
     .venv\Scripts\activate
     python -m pip install pyusb libusb==1.0.30.post2 git+https://github.com/superna9999/pyamlboot@d2857f4371bcdb7a90d885f24987e03b6d647a8a
     $dll = python -c "import libusb, os; print(os.path.dirname(libusb.__file__))"
     Copy-Item "$dll\_platform\windows\x86_64\libusb-1.0.dll" .venv\Scripts\
     ```
   - Copy [`tools/superbird/windows_fix.py`](../tools/superbird/windows_fix.py) from this repo into the `superbird-tool`
     folder. Run every command below from that folder, with the venv active: activating it is also what lets the tool find
     `libusb-1.0.dll`.
   - If Windows refuses to run `activate`, run `Set-ExecutionPolicy -Scope Process RemoteSigned` first. It lasts until you
     close the window.
   - In a new PowerShell window later, go back to this folder and run `.venv\Scripts\activate` again.
   - Unplug the Car Thing. Hold buttons 1 and 4 while you plug it in, and let go a few seconds later (3 seconds worked). The
     screen stays black.
   - **The USB port matters more than anything else here.** In testing, the PC's onboard ports dropped the connection
     partway, and a powered USB hub worked. If a port
     fails, try others before anything else, and a powered hub among them.
   - Open [Zadig](https://zadig.akeo.ie/), choose the `GX-CHIP` device and install the `WinUSB` driver for it (`libusbK`
     also worked). Make sure `GX-CHIP` is the one selected, because Zadig replaces the driver of whatever is. After moving
     to a new port, check in Zadig that `GX-CHIP` still has it (guess).

2. **Check USB recovery mode.** (guess)
   - Plug in again while holding buttons 1 and 4, then run:
     ```powershell
     python windows_fix.py --find_device
     ```
   - It should say "Found device booted in USB Mode". The backup in step 3 found the device the same way, but this exact
     command has not been run here.
   - "Found a potential device that is not ready" points to the driver, or to a Car Thing stuck after an earlier error:
     unplug it for 10 seconds and plug in again holding buttons 1 and 4. Then repeat the Zadig step, or try `libusbK` there.
   - Nothing found: try other cables and ports. The Car Thing is picky about both ([Readme](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L284-L285)).
   - Still nothing: stop here.

3. **Back up twice.**
   - Make a folder outside any Git repo, on a drive with at least 15 GB free. The tool **deletes the folder you give it** if
     it already exists, so use new names ([code](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L342-L347)).
     ```powershell
     mkdir C:\carthing-backup
     python windows_fix.py --dump_device C:\carthing-backup\backup-1
     python windows_fix.py --dump_device C:\carthing-backup\backup-2
     ```
   - Run the second straight after the first. If you have to plug in again, hold buttons 1 and 4. If the Car Thing starts
     normally in between, it may change its own data: delete both backups and start this step again.
   - Each run has to end with "device dump complete". On a working port each takes about 5 minutes.
   - **After any error or timeout, the Car Thing stays listed but stops answering** until it loses power. Unplug it for
     10 seconds, then plug in again holding buttons 1 and 4. Running the command again without that fails straight away.
   - If a run stops partway through one big partition (usually `data`), you can read only what is missing into that same
     folder, after the replug above. For example:
     ```powershell
     python windows_fix.py --dump_partition data C:\carthing-backup\backup-2\data.ext4
     python windows_fix.py --dump_partition settings C:\carthing-backup\backup-2\settings.ext4
     ```
     The file names have to match the other backup's. This is fine because holding buttons 1 and 4 keeps the Car Thing
     from starting, so nothing on it changes between the two runs. The check below still compares every file.
   - Check both. The tool can hide errors, so this matters more than its messages:
     ```powershell
     cd C:\carthing-backup
     function Get-Hashes($folder) { Get-ChildItem $folder -File | Get-FileHash | ForEach-Object { "$(Split-Path $_.Path -Leaf) $($_.Hash)" } }
     function Test-Backup($folder) {
         $files = Get-ChildItem $folder -File
         $empty = @($files | Where-Object Length -eq 0).Count
         $different = @(Compare-Object (Get-Content hashes.txt) @(Get-Hashes $folder)).Count
         if ($files.Count -eq 17 -and $empty -eq 0 -and $different -eq 0) { "$folder is GOOD" }
         else { "$folder is BAD: $($files.Count) files, $empty empty, $different differences" }
     }
     Get-Hashes backup-1 | Set-Content hashes.txt
     Test-Backup backup-1
     Test-Backup backup-2
     ```
   - Both have to say **GOOD**. If one says BAD or you see an error, stop.

4. **Keep copies.** (guess)
   - Keep the backup folder on the PC, and leave a note such as `README.txt` in `C:\carthing-backup` itself, not in
     `backup-1` or `backup-2` (the check expects exactly 17 files there), saying what it is and not to delete it.
   - Copy `backup-1` and `hashes.txt` to a drive that is not in this PC as well, so a dead disk cannot take the only copy. Then check that copy in the same PowerShell window,
     for example with `Test-Backup E:\backup-1`. It has to say GOOD too.
   - Never put a backup in a Git repo.
   - The backup holds what is on the device now, which may not be factory Spotify firmware. Keep a stock image as well. The
     owner still has to choose and check one.
   - Download `ThingLabsOSS/superbird-fip-tools` too. It can put the stock `boot0` and `boot1` back
     ([how](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md)).

5. **Test one harmless write.** (guess)
   - First load the helper program with a small read, because on Windows `superbird_tool.py` fails at that part on its
     own. Plug in holding buttons 1 and 4, then:
     ```powershell
     python windows_fix.py --dump_partition misc $env:TEMP\misc-check.dump
     ```
     The write below then finds the Car Thing ready and skips that part (guess).
   - Write the logo back with the bytes it already has:
     ```powershell
     python superbird_tool.py --restore_partition logo C:\carthing-backup\backup-1\logo.dump
     ```
   - Unplug, then plug in without holding a button. It should start with its logo, as before. If not, go to step 8.

6. **Test the full way back.** (guess)
   - Make a copy without the bootloader, so the riskiest write is left out. The bootloader on the device stays as it is.
     ```powershell
     Copy-Item C:\carthing-backup\backup-1 C:\carthing-backup\restore -Recurse
     Remove-Item C:\carthing-backup\restore\bootloader.dump
     ```
   - First load the helper program with a small read, because on Windows `superbird_tool.py` fails at that part on its
     own. Plug in holding buttons 1 and 4, then:
     ```powershell
     python windows_fix.py --dump_partition misc $env:TEMP\misc-check.dump
     ```
     The write below then finds the Car Thing ready and skips that part (guess).
   - Then restore:
     ```powershell
     python superbird_tool.py --restore_device C:\carthing-backup\restore
     ```
   - This writes env, then every partition in the backup except the bootloader
     ([code](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L360-L407)). If `data` or `settings` were missing, it would reset the device
     instead, which is why step 3 counts the files.
   - Near the end it prints "Flashing bootloader failed". That is expected here, because the file is not there. Any other error
     is not expected: stop.
   - Plug in without holding a button and check that the Car Thing works as before. Only that proves the way back.

7. **Only after step 6 works, flash Debian.** (guess)
   - Download the landscape release of <https://github.com/bishopdynamics/superbird-debian-kiosk> and unpack it.
   - If its folder has a `bootloader.dump`, remove that file. Keep everything else: its env is what starts Debian.
   - First load the helper program with a small read, because on Windows `superbird_tool.py` fails at that part on its
     own. Plug in holding buttons 1 and 4, then:
     ```powershell
     python windows_fix.py --dump_partition misc $env:TEMP\misc-check.dump
     ```
     The write below then finds the Car Thing ready and skips that part (guess).
   - Then flash:
     ```powershell
     python superbird_tool.py --restore_device <image folder>
     ```
   - The image's own instructions use an older tool, and they do not leave the bootloader out. This combination is untested.

8. **If something breaks.** (guess)
   - Unplug, hold buttons 1 and 4, plug in, and check step 2 again.
   - If `C:\carthing-backup\restore` does not exist yet, make it with the two copy commands from step 6. If it exists,
     leave it: running the copy again would nest a second copy inside it.
   - Then do step 6's small read and restore.
   - If it still does not start, ask before doing more. The next thing to try is the stock `boot0` and `boot1` from step 4.
   - What this cannot fix: a hardware fault, or a Car Thing that never shows up in step 2 again.

Before any image that writes `reserved`, such as Nocturne, raw copies of `reserved`, `boot0` and `boot1` are needed too.
[`tools/superbird/raw_capture.py`](../tools/superbird/raw_capture.py) reads them in USB burn mode without sending a write
command. **It is not enough alone.** Copy the same areas from the running system first ("method B" in the way-back
research, `docs/research/yocto-way-back.md`), because a burn-mode session may itself change `reserved`; then run the
script, and rely on the copies only if both sets agree. The script has only been tested against a fake device, never run
on a Car Thing (guess): read [its notes](../tools/superbird/README.md) first.

`boot0` and `boot1` do not have to hold the same bootloader: on the one device read so far they differ. Writing one
stock image to both, as the fip-tools route in steps 4 and 8 does, replaces whatever `boot1` held, so take those raw
copies before trying it.

## Part 2: set up hello world

Only after the way back is proven (step 6) and the device runs the Debian image (step 7).

9. Networking: the Car Thing talks to the desktop over a USB network link, no Pi needed. Note which driver Windows uses (RNDIS or CDC-NCM) and the static addresses that work, in the git-ignored `AGENTS.local.md` (ticket #2). Our own image will use CDC-NCM.
10. SSH in (`superbird` / `superbird`, port 2022 through the Pi). Run `sudo evtest` and record what the dial and every button send in [input-map.md](input-map.md).
11. Copy `device/ui/` to `/home/superbird/sidething/ui` and an aarch64 Linux build of `sidething-device-core` to `/home/superbird/sidething/` (guess: the cross-build steps are not written yet; see `device/core/SPEC.md`). Copy your `config/local.toml` (made from `config/example.toml`) to `/home/superbird/sidething/config/local.toml` (guess: path): the unit passes that file to the core, which will not start without it.
12. Install the unit: `sudo cp device/system/sidething-core.service /etc/systemd/system/ && sudo systemctl enable --now sidething-core`.
13. Point the kiosk at `http://localhost:8765/` (guess: setting name in the kiosk WebUI or config file).
