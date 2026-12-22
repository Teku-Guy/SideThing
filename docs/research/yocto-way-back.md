# The way back from our Yocto image (research)

Question: if we flash our Yocto image (built on `meta-superbird`) onto the Car Thing, can
the device always be brought back: to factory firmware, to the owner's backup, to the
Debian kiosk, and to our image again? What has to be saved first, and what can go wrong
at each step of the flash?

Answered from source files at pinned commits, upstream docs, one upstream pull request
and one upstream issue. Nothing was downloaded as a binary, built, run or flashed, and no
device was touched. PC-only checks on files the project already had (A, B, O and P, plus a
reading of our own archive's step list) are reported at the end. This builds on
[nocturne-flash.md](nocturne-flash.md) and does not repeat it.

## For the owner

**Verdict: USB recovery mode survives everything our flash writes, and our own archive can
be flashed again from it. Both are solid on paper. The owner's own copies can also bring
this unit back to its backup, without any third-party file, but only once those copies
exist: raw copies of the start of the user area, `reserved`, `boot0`, `boot1` and the gaps
between partitions have not been taken yet. Do not flash before they are taken by two
methods that agree. That way back has never been run as a whole.**

**One more thing waits for those copies:** that our boot file carries the first stage this
unit's ROM really starts. So far it is matched only against the backup's `bootloader.dump`,
which may be a copy of the user area instead of `boot1` (section 1). `boot1.raw` settles it.

**The main way back returns to the backup, not to a clean factory device.** The backup is
stock firmware 8.9.2 plus whatever had been changed on the device before it was taken; it
is not proven to be clean factory. Only the optional route, Terbium's archive, aims at clean
factory firmware (8.2.5). This unit already runs that archive's first stage when it is sent
over USB, but nobody has started it from the eMMC here, or run the archive over burn mode.

**No flash of our image has been run on this device.** The one part of the way back that is
proven here is the backup restore: on 2026-12-20 a full restore of the backup was read back
and matched it on all 17 files. That was on the stock partition layout. It did not cover
`reserved`, `boot0` or `boot1`, and it does not show that a restore puts back the whole `env`
partition: the tool writes only its first 64 KiB, and the other bytes had not been
overwritten that day `(guess)` (section 6). `docs/setup-device.md` has not been updated to say so: its
step 6 is still marked `(guess)`.

### State of the routes

| Route | Status | The one thing that would move it up |
| --- | --- | --- |
| Flash our image again after a failed flash | proven by upstream on hardware (fip-tools wiped the user area and re-flashed from USB; one flashthing user did exactly this after a failed flash). Not on this unit, not from Windows | check D: `flashthing-cli` answers from the flashing PC |
| **Back to the owner's backup (the main way back)**: stock 8.9.2 plus whatever had been changed on it, not proven clean factory | inferred, from parts that are each documented or done. A flashthing restore folder puts back the start of the user area, `reserved` (partition table and key area included), the whole `env` partition and both boot partitions from the owner's own files, using the same two step types our flash uses; then `superbird-tool --restore_device`, proven on this device on 2026-12-20 (all 17 files read back identical), puts back the rest. Uses only the owner's bytes, so it does **not** depend on the first-stage mismatch. Untested as a whole | raw copies that agree between two methods (checklist steps 4 and 5), and the restore folder prepared and reviewed (checklist step 10) |
| Back to the Debian kiosk, **as a fresh install** | from the owner's backup state, `docs/setup-device.md` step 7: done by this project. Anything set up on the kiosk since is gone unless it was saved first | the route above |
| To clean factory 8.2.5 with Terbium's archive (optional; the only route that aims at clean factory) | inferred. The archive's first stage differs from the one on this unit's eMMC, but it is byte-identical to the one this unit accepts and runs over USB in every backup session (check O, see 2 below). The archive itself is tested upstream only over fastboot; over burn mode it is inferred | nothing on the PC; keep it as the second route, behind the owner's copies |
| Back to our image | proven by upstream on hardware as the normal install; upstream's own flash recipes re-flash with `flashthing-cli` and no flags, which is burn mode. Not on this unit | the first flash itself |

### What is solid

- USB recovery mode (hold buttons 1 and 4 while plugging in) lives in the chip's ROM,
  which reads the buttons and USB before any eMMC content. Upstream verified it with the
  whole user area zeroed. Its statement that the same holds with `boot0` and `boot1`
  wiped is documented but we found no test of it in fip-tools (section 4).
- Our archive has four flash steps. The board layer adds a fifth only when a build sets
  `MAINLINE_FLASHTHING_WITH_BANDAID = "1"`; ours does not, and its built `meta.json` has
  exactly four (section 4). We found nothing in those steps, and nothing the new
  bootloader or our Linux does by itself, that writes outside the eMMC. With our
  firmware chain, an eFuse write is not possible from Linux or from the mainline
  bootloader: the secure firmware under them has no eFuse-write call (section 4).
- Our boot file carries the same first stage as the owner's `bootloader.dump` (check B). If
  that is also what `boot1` holds, the flash does not change the one piece the ROM verifies.
  That is **not confirmed yet**: it needs the 64 KiB comparison with `boot1.raw` (section 1,
  verification step 5).
- A power cut or USB drop in any of our four steps leaves a device that either still
  starts the old system, or shows a black screen or restarts in a loop. In all of those
  states the expected fix, inferred from source (section 4), is the same: buttons 1 and
  4, then run our archive again. If a help screen or menu appears instead of a black screen,
  press nothing; unplug and change the cable or port (section 4).
- The serial number and Bluetooth address are in the chip's eFuses, not on the eMMC. The
  flash cannot change them.
- Every area our flash overwrites **can** be covered by a copy: the backup has the named
  partitions, and section 1 says how to save the rest (the start of the user area,
  `reserved`, `boot0`, `boot1` and the gaps between partitions). Until that is done, those
  areas have no checked copy, and AGENTS.md rule 2 does not allow the flash.

### What keeps this from a plain "yes"

1. **The owner's way back has never been run as a whole.** The last part, the backup
   restore, is proven here. The first part is ours (section 6), and two of its inputs do
   not exist yet: the raw copies (checklist steps 4 and 5) and the restore folder
   (checklist step 10). The second capture also needs a script nobody has written.
2. **Terbium's factory archive would change this unit's first stage.** This concerns only
   the optional factory route; the owner's way back writes the owner's own bytes. The
   first 64 KiB of the owner's `bootloader.dump` differ from the archive's first stage
   (check B); that `boot1` holds the owner's is to be confirmed against `boot1.raw`.
   Check O answered most of the worry: `superbird-tool` starts burn mode by
   sending exactly the archive's first stage over USB, and this unit accepted and ran it
   in every backup session, memory start-up included. The chip should apply the same
   signature check when it starts from the eMMC `(guess)`. Not shown: that it starts
   from the eMMC here, and that the rest of the archive works over burn mode.
3. **Burn mode is never strictly read-only.** Every burn-mode step, even one that only
   asks a question, first loads the vendor program into RAM. That program may itself
   rewrite parts of `reserved` or its environment while it starts `(guess)`. On the
   device as it is today those sectors are the vendor's own. On a device with our
   layout they sit inside our partitions, so a "harmless" look in burn mode after the
   flash may damage the Yocto install (section 1).
4. **The key area.** The one area of unknown content is the 256 KiB key area inside
   `reserved`. Our flash overwrites it. Everyone who used the factory archive has also
   overwritten it, and upstream reports stock firmware working afterwards, but nobody
   documents what was in it. If it holds device keys, our copy is the only one there will
   ever be. So two different methods must read it and agree; if they do not, or one of
   them cannot read it, stop (section 1).
5. **The factory archive over burn mode is untested, and may time out.** Its author
   tested it over fastboot, which AGENTS.md rule 3 bans. Over burn mode, two of its
   steps start with one big erase that flashthing gives 10 seconds. A user hit that
   limit on a smaller erase (flashthing issue #5). Our own archive has the same
   exposure in step 4; the fix that user found is to flash with `sparse` off.
6. **`flashthing-cli` gives weak signals.** It exits with status 0 even when the flash
   failed. Its `done!` does not prove the bytes landed: it ignores how many bytes the USB
   transfer really sent and never reads back what it wrote (section 4). It is untested on
   Windows by its author, and run with no path it flashes whatever is in the current
   folder. One of its one-letter flags (`-f`) selects fastboot, and `--unbrick` writes a
   bundled recovery image from sector 0 whatever else is on the command line.
7. **Permanent actions exist, but only if someone asks for them.** The vendor burn-mode
   program has working eFuse-write, permanent write-protect and raw eMMC-register
   commands. Nothing in our flash calls them. A third-party archive could: flashthing
   runs any device command an archive's `meta.json` contains, without asking. So every
   archive that is not ours gets its `meta.json` read first.

### Before the first Yocto flash, in this order

1. Done, PC only: the owner's two `bootloader.dump` copies match each other; our
   `superbird-boot.bin` is 2,097,152 bytes and its first stage is byte-identical to
   the first 64 KiB of the owner's `bootloader.dump` (checks A and B). Repeat this
   comparison after every rebuild. Whether that is also the first stage the ROM starts is
   settled only in step 5. Any route that builds a boot image must take its first stage
   from the owner's own copies, never from a third-party file.
2. Done, PC only: the first stage `superbird-tool` sends over USB is the one in Terbium's
   archive (check O), and the owner's backup holds stock firmware 8.9.2 while the archive
   is 8.2.5, which likely explains the two first stages (check P). Use the owner's copies
   as the first way back and Terbium's archive only if they fail.
3. From the running Debian system, over SSH, list `/dev/mmcblk*` and record the boot
   partition size, the user-area size, the eMMC part name and which boot partition the ROM
   uses (section 1). These are reads of Linux files. If the boot selection is not `boot1`,
   stop. Also save anything on the kiosk worth keeping (apps, services, settings, SSH keys):
   the way back to the kiosk is a fresh install.
4. **First capture, method B**, from the running Debian system, streamed over SSH to the PC
   from Git Bash or WSL and never saved on the eMMC: the start of the user area,
   `reserved`, `boot0`, `boot1` and the gaps, into a new folder of its own (section 1).
   The block must end with `ALL OK`.
5. **Second capture, method A**, in burn mode, into a different new folder; it must never
   overwrite the first. No tool exists yet: it needs a new read-only script and a change to
   the allowed-command list in `tools/superbird/windows_fix.py`, reviewed in a PR, and a
   person runs it. Then do every check in section 1, "How to verify the copies". **Stop here
   and do not flash if** the two captures disagree on the key area, or either method cannot
   read it; if the partition table or any other file differs in a way section 1 does not
   explain; or if the first stage the ROM starts is not established, or is not the one in
   `bootloader.dump` and in our `superbird-boot.bin`.
   Keep both captures with the backup, off the PC too.
6. Optional, owner decision: get Terbium's factory reset archive (298 MB of Spotify
   firmware from a third-party host), check its SHA-256 against Terbium's manifest, test
   the zip, and read its `meta.json`: only `log`, `writeUserArea` and
   `writeBootPartition` steps, the same list as section 2. Make a copy with both
   `sparse` flags off. The owner's way back does not need it.
7. Prepare our flash folder: check the zip's hash, extract it, and read its `meta.json`.
   It must hold exactly these four steps and nothing else: `bulkcmd` `amlmmc key`;
   `writeBootPartition` hwpart 1 `superbird-boot.bin`; `writeBootPartition` hwpart 2
   `superbird-boot.bin`; `writeUserArea` lba 0 `superbird.wic`. Set `"sparse": false`
   on the `.wic` step. Any other step, such as a fifth `writeUserArea` for
   `bandaid.ext4`, means the build changed: stop and re-read section 4. Keep the
   env-only zip out of that folder.
8. Get `flashthing-cli` for Windows: build it from tag `v0.6.0` (commit `8014613`), or
   download `flashthing-cli-windows-x86_64.exe` from the v0.6.0 release and compare its
   SHA-256 with the digest GitHub lists for it (section 4). Owner decision: either way
   it is a program from a third party. Then, only after step 5, prove it can talk to the
   device from the PC that will flash, with one command that touches no storage (check D).
9. **Needs the owner's decision under AGENTS.md rule 3; skip it unless the owner says yes.**
   Load our signed bootloader into RAM only and look at the screen (section 5). The test
   ends with the device waiting for fastboot commands. Send it nothing. It also needs a
   Linux host, or a reviewed change to `windows_fix.py`, which today refuses
   `--burn_mode`. The flash does not depend on it.
10. Prepare and review the restore folder for the owner's way back (section 6): a
    `meta.json` with only `writeUserArea` and `writeBootPartition` steps that write the
    owner's own `user-start.raw`, `reserved.raw`, `env.dump`, `boot0.raw` and `boot1.raw`.
    Untested.
    Write the round-trip legs and the read-back into `docs/setup-device.md` with the exact
    files, and have the owner approve the flash under AGENTS.md rule 2.
11. Right before flashing: confirm the device is in USB mode (`--find_device` as in
    `docs/setup-device.md`), on the USB port and powered hub that worked for the
    backups, with every other program that might talk to the device closed. From the first
    flash on, if a help screen or boot menu appears when buttons 1 and 4 are held, press
    nothing: unplug, change the cable or port, try again (section 4). Turn off
    sleep and USB selective suspend in the Windows power plan for the length of the
    write (about 3 minutes with `sparse` off, going by issue #5), and turn them back on
    after.
12. A person flashes, with the full path to the checked folder and no flags: never
    `--unbrick`, `-f`/`--fastboot`, `--console`, `-s`/`--stock` or `--sparse`. Output that
    does not end with `done!` is a failed flash. `done!` alone is not proof either: the
    proof is that the device starts our image.
13. If the way back is ever used: after each restore of raw areas, read them back and
    compare before going on (section 6, "Read back after (e1)"). The rule about screens in
    step 11 applies here too.

## Sources

Prefixes from [nocturne-flash.md](nocturne-flash.md) keep their commits: `N:`
(`usenocturne/nocturne` `fda77b6`), `B:` (`JoeyEamigh/yocto-superbird` `bcba744`), `F:`
(`JoeyEamigh/flashthing` `8014613`), `T:` (`addidotlol/terbium` `419da73`), `S:`
(`ThingLabsOSS/superbird-tool` `da05fb4`), `UB:` (`spsgsb/uboot` `fd61b37`), `FT:`
(`ThingLabsOSS/superbird-fip-tools` `a1696cf`). More:

| Repo | Commit | Why |
| --- | --- | --- |
| `ThingLabsOSS/superbird-uboot` | `89aaad01944b8f9c3962b6a5695b453e5d5e1bb7` | the mainline U-Boot our build compiles, pinned in [B: superbird-uboot_git.bb#L9-L10](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L9-L10). `SBU:` |
| `gregkh/linux` | `bff90486aa66dbad83a0777f3c17e34fcf26a3e5` | the commit our kernel recipe pins ([B: linux-superbird_7.0.2.bb#L11-L12](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-kernel/linux/linux-superbird_7.0.2.bb#L11-L12)). The recipe fetches it from kernel.org; this is the GitHub mirror of the same commit ID. `K:` |
| `ARM-software/arm-trusted-firmware` | `8bcd40a58d98dce5fcf63acc0482db0ff8fb08ab` | base of the secure firmware (BL31) our build embeds. `TFA:` |
| `ThingLabsOSS/superbird-fip-tools` | `b1992a16cc9aa393920b701d1d39c3fedfb68d8d` | the commit our build compiles ([B: superbird-fip-tools-native_git.bb#L7](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-fip-tools/superbird-fip-tools-native_git.bb#L7)). `FTb:` |
| `frederic/superbird-bulkcmd` | `4b0a49abcbc71fae9fc1b2e47be8aa1b4dcacb2e` | where the `fastboot flashing unlock` warning comes from. `BC:` |

Limits on these sources:

- Everything from `UB:` describes Spotify's published vendor U-Boot. That the program
  running on the device in burn mode matches it is an inference, so those claims are
  `(guess)`.
- The fip-tools docs read here are at `a1696cf`, the newer head. Our build compiles
  `b1992a1`. The docs at the two commits were not compared line by line.
- `8014613` is flashthing's tag v0.6.0 and the head of its `main` branch on the day of
  writing. There is nothing newer to read.

Web sources, used only where marked: flashthing pull request
[#4](https://github.com/JoeyEamigh/flashthing/pull/4) (merged; its author's own test
report), flashthing issue [#5](https://github.com/JoeyEamigh/flashthing/issues/5) (one
user, one unit), and Nocturne issue
[#33](https://github.com/usenocturne/nocturne/issues/33).

## 1. Saving what the dump misses

### What is in those areas

- `boot0` and `boot1` are separate hardware partitions of the eMMC. Each holds one
  spacer sector, then the first stage (BL2, 64 KiB), then the signed bundle with U-Boot
  ([FT: docs/emmc-layout.md#L15-L25](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L15-L25)).
  They are 4 MiB on Samsung parts and 2 MiB on Kioxia parts
  ([FT: python/flash_boot_partition.py#L48-L57](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L48-L57)).
- **The start of the user area**, sectors 0 to 73727 (36 MiB): sector 0, a copy of the
  bootloader from sector 1, then a stretch that belongs to no partition. The backup has a
  file called `bootloader.dump`, but depending on the eMMC part it may be a copy of `boot1`
  instead, and it never holds sector 0 (next heading).
- `reserved` is 64 MiB of the user area starting at sector 73728 (36 MiB)
  ([F: lib/src/partitions.rs#L27-L31](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L27-L31),
  [UB: include/emmc_partitions.h#L43-L61](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/emmc_partitions.h#L43-L61)).
  The vendor source places these inside it: the partition table at offset 0, the key
  area at 16 KiB (256 KiB long), eMMC test patterns at 3, 6 and 7 MiB, a device tree copy
  at 4 MiB and "DDR parameters" at 8 MiB
  ([UB: drivers/mmc/aml_emmc_partition.c#L115-L142](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/aml_emmc_partition.c#L115-L142),
  [UB: include/emmc_partitions.h#L58-L61, #L94-L114](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/emmc_partitions.h#L58-L114)). `(guess)`
- **The gaps between partitions.** The stock layout leaves 16 MiB empty after `reserved`
  (`cache`, inside that gap, has size 0) and 8 MiB before each later partition from `fip_a` to
  `data`: 15 gaps, 128 MiB in all
  ([F: lib/src/partitions.rs#L21-L111](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L21-L111)).
  The backup does not hold them. Our image fills the first 1.43 GB of the user area, and its
  first boot creates a `data` partition in the rest, so all of them can be overwritten. The
  vendor source defines them as spacing: an 8 MiB `PARTITION_RESERVED` between partitions
  and 32 MiB after the 4 MiB boot area
  ([UB: include/emmc_partitions.h#L35-L36](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/emmc_partitions.h#L35-L36)).
  They are believed unused `(guess)`, but rule 2 asks for a copy of everything the flash
  overwrites, so both methods below save them.
- **A copy of the whole user area is not needed, and is never a restore image.** Taken from
  the running system, it has file systems in use while it is read, so its partitions can be
  inconsistent. If one exists, use it only as a source for the gaps and sector 0. Never
  write it back in one piece. The named partitions come from the backup, which was taken in
  burn mode with nothing running.

### What `bootloader.dump` really contains

Read from source, so `(guess: that the device runs this source)`:

- `superbird-tool` saves `bootloader` by sending `upload store bootloader normal 0x200000`
  ([S: superbird_device.py#L540-L553](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L540-L553)). The data
  crosses USB in pieces of 64 KiB, but for this one name the vendor program first reads the
  whole 2 MiB into RAM in a single go
  ([UB: optimus_buffer_manager.c#L101-L115, #L200-L211](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/usb/gadget/v2_burning/v2_common/optimus_buffer_manager.c#L101-L115)),
  with `store_boot_read`, which runs its `rom_read` command
  ([UB: optimus_download.c#L516-L520](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/usb/gadget/v2_burning/v2_common/optimus_download.c#L516-L520),
  [UB: common/cmd_burnup.c#L257-L282](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_burnup.c#L257-L282)).
- `rom_read` moves the start 512 bytes on, reads sectors 1 to 4096 of the user area, then switches
  to `boot0` and reads the same sectors **into the same memory**, then does it again for
  `boot1`. The last successful read wins. If a read fails, it stops there and still reports
  success
  ([UB: common/store_interface.c#L1588-L1647](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/store_interface.c#L1588-L1647)).
- So what the file holds depends on the size of the boot partitions, which is not recorded
  yet for this unit (checklist step 3):
  - **4 MiB: the whole file is `boot1`, sectors 1 to 4096.**
  - **2 MiB: the whole file is the user area, sectors 1 to 4096.** Reading sectors 1 to 4096
    of a boot partition would run one sector past its end, so that read is refused whole,
    before any data moves
    ([UB: drivers/mmc/mmc.c#L319-L325](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L319-L325)), and the user area's
    bytes stay in RAM.
- It never contains sector 0 of anything.

What follows from that:

- On a 4 MiB part the dump is good evidence of what the ROM starts from, and is no copy of
  the user area. On a 2 MiB part it is the other way round, and only `boot1.raw` shows what
  the ROM starts from. **Until the size is known, do not treat the dump as a checked copy of
  either area.** If all copies are the same, as the vendor writes them, the difference does
  not show; the raw copies will tell (verification step 5).
- **This limits check B.** Wherever this document says "this unit's first stage", "the owner's
  first stage" or "the first stage this unit already runs", it means the first 64 KiB of the
  owner's `bootloader.dump`. That it is what the ROM starts is `(guess)` until confirmed
  against the copy of the boot partition the ROM uses: `boot1.raw`, if the boot selection read
  from Linux says so (verification step 5).
- **It also limits every use of `--stock-bootloader <owner's dump>` below.** Use the dump that
  way only after that comparison has passed. If it fails, the first 2 MiB of `boot1.raw` are
  the right boot image, info sector included.
- Writing the 2 MiB dump at sector 1 ends on sector 4096. The device's own partition table
  gives `bootloader` 4 MiB (sectors 0 to 8191), though flashing tools treat it as 2 MiB, so
  sector 4096 is still inside it. That does no harm: nothing else lives before `reserved` at
  73728, and the vendor's own writer puts the same sectors there
  ([UB: common/cmd_aml_mmc.c#L487-L512](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L487-L512)).
- The restore folder therefore writes the user-area start from `user-start.raw`, a plain
  copy of sectors 0 to 73727, and does not use `bootloader.dump` at all (section 6).

### Which tools refuse

- `superbird-tool` refuses `reserved` by name
  ([S: superbird_device.py#L410-L412](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L410-L412)).
  It has no command for `boot0` or `boot1`.
- `flashthing` refuses `reserved` too
  ([F: lib/src/aml.rs#L906-L909](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L906-L909)).
  Its CLI can send one device command (`--bulkcmd`), but has no way to save device
  memory to a file
  ([F: README.md#L74-L92](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/README.md#L74-L92)).
- `fip-tool` and `flash_boot_partition.py` only write the boot partitions. Neither reads
  them ([FT: python/flash_boot_partition.py#L158-L205](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L158-L205)).
- Terbium cannot read at all ([nocturne-flash.md](nocturne-flash.md), section 1).
- The device's own program refuses any read, write or erase that touches the key area,
  sectors 73760 to 74271, unless `amlmmc key` was sent first
  ([UB: drivers/mmc/mmc.c#L44-L72, #L326-L327](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L44-L72),
  [FT: docs/emmc-layout.md#L130-L142](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L130-L142)).
  `amlmmc key` only sets a flag in RAM ("disprotect key partition"); it writes nothing
  ([UB: common/cmd_aml_mmc.c#L1612-L1630](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L1612-L1630),
  [S: uboot-command-reference.txt#L157](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/uboot-command-reference.txt#L157)).
  So step 1 of our flash is not a read: it switches the guard off for the writes that
  follow. The flag stays set until the vendor program runs its eMMC start-up code again
  or loses power, so after any session that sent `amlmmc key`, power-cycle the device
  before doing anything else with it.

**No upstream tool or doc gives a ready command that saves these areas to files.**
Upstream documents the pieces. Both methods below are put together from those pieces
and are `(guess)` until run.

### Burn mode sends no write command, but it is not strictly read-only

Every burn-mode session starts by loading the vendor program into RAM and running it.
In the published source, that program's eMMC start-up code can write by itself, before
any command of ours arrives `(guess: that the device runs this source)`:

- It checks three test patterns inside `reserved`. If a checksum is wrong it prints
  "check ... failed,need to write" and writes the pattern back
  ([UB: drivers/mmc/mmc.c#L1794-L1830](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L1794-L1830),
  called from [#L1882-L1894](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L1882-L1894)).
- It compares the partition table in `reserved` with the one its device tree describes.
  If they differ it prints "update rsv with dtb!" and rewrites the table in `reserved`
  ([UB: drivers/mmc/aml_emmc_partition.c#L1254-L1288](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/aml_emmc_partition.c#L1254-L1288)).
- Its board start-up code can save the environment in some states
  ([UB: superbird_production.c#L735-L747, #L864-L872](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/board/amlogic/superbird_production/superbird_production.c#L735-L747)).
- `mmc dev 1 1` and `mmc dev 1 2` rewrite one eMMC register (EXT_CSD byte 179), changing
  only the three "which area am I talking to" bits and keeping the "which area to boot from"
  bits ([UB: drivers/mmc/mmc.c#L921-L931](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L921-L931)). `mmc dev 1 0`
  goes back by resetting the eMMC, after which the program takes the user area as selected
  ([UB: common/cmd_mmc.c#L97-L110, #L423-L427](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_mmc.c#L97-L110),
  [UB: drivers/mmc/mmc.c#L1744-L1751](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L1744-L1751)). A power cycle
  resets those bits too `(guess: eMMC standard, not this source)`.

So the honest wording for any burn-mode check or dump is: **it sends no write command;
the vendor program may itself rewrite `reserved` or its environment `(guess)`.**

What that means in practice:

- On the device as it is today (stock layout), these are the vendor's own sectors and
  the same thing already happened in every `superbird-tool` session, including the two
  backups whose hashes matched. The risk is small, but it is a reason to take the Linux
  copy (method B) first: a burn-mode session could repair or rewrite a pattern or the
  table before we have a copy of what was there.
- On a device with our layout there is no `reserved`. Sectors 73728 onward are inside
  the first 1.43 GB that our image fills. If the vendor program decides to write a
  partition table or a pattern there, it damages our install. Whether it does depends on
  whether its device tree carries a partition list, which was not checked. So after the
  flash, enter burn mode only when ready to flash again.

### What to save, and where to put it

Both methods save the same files under the same names, so each capture gets **its own new
folder**: `raw-method-b` for the first, `raw-method-a` for the second. The second capture
must never overwrite the first, and neither folder is ever reused for a later read-back.

| File | First sector | Sectors | First (hex) | Sectors (hex) | Bytes |
| --- | --- | --- | --- | --- | --- |
| `user-start.raw` | 0 | 73728 | `0x0` | `0x12000` | 37,748,736 |
| `reserved.raw` | 73728 | 131072 | `0x12000` | `0x20000` | 67,108,864 |
| `gap-before-env.raw` | 204800 | 32768 | `0x32000` | `0x8000` | 16,777,216 |
| `gap-before-fip_a.raw` | 253952 | 16384 | `0x3e000` | `0x4000` | 8,388,608 |
| `gap-before-fip_b.raw` | 278528 | 16384 | `0x44000` | `0x4000` | 8,388,608 |
| `gap-before-logo.raw` | 303104 | 16384 | `0x4a000` | `0x4000` | 8,388,608 |
| `gap-before-dtbo_a.raw` | 335872 | 16384 | `0x52000` | `0x4000` | 8,388,608 |
| `gap-before-dtbo_b.raw` | 360448 | 16384 | `0x58000` | `0x4000` | 8,388,608 |
| `gap-before-vbmeta_a.raw` | 385024 | 16384 | `0x5e000` | `0x4000` | 8,388,608 |
| `gap-before-vbmeta_b.raw` | 403456 | 16384 | `0x62800` | `0x4000` | 8,388,608 |
| `gap-before-boot_a.raw` | 421888 | 16384 | `0x67000` | `0x4000` | 8,388,608 |
| `gap-before-boot_b.raw` | 471040 | 16384 | `0x73000` | `0x4000` | 8,388,608 |
| `gap-before-system_a.raw` | 520192 | 16384 | `0x7f000` | `0x4000` | 8,388,608 |
| `gap-before-system_b.raw` | 1593432 | 16384 | `0x185058` | `0x4000` | 8,388,608 |
| `gap-before-misc.raw` | 2666672 | 16384 | `0x28b0b0` | `0x4000` | 8,388,608 |
| `gap-before-settings.raw` | 2699440 | 16384 | `0x2930b0` | `0x4000` | 8,388,608 |
| `gap-before-data.raw` | 3240112 | 16384 | `0x3170b0` | `0x4000` | 8,388,608 |
| `gap-tail.raw`, only if there is a tail | `<end>` | `<size>` - `<end>` | the same, in hex | the same, in hex | 512 times the sectors |
| `boot0.raw`, `boot1.raw` | 0 of their own partition | 4096 or 8192 | `0x0` | `0x1000` or `0x2000` | 2,097,152 or 4,194,304 |

`user-start.raw` ends exactly where `reserved.raw` begins. One more gap may sit at the very
end of the device. Stock `data` ends at sector 7733248, or 7634944 on devices with the
smaller one: take 3256496 plus the size in bytes of the backup's `data` file divided by 512.
Call that `<end>`, and call the user-area sectors from `/sys/block/mmcblk0/size` `<size>`. If
they are equal there is no tail. If `<size>` is larger, save the rest as `gap-tail.raw` with
both methods. If `<size>` is smaller, something is wrong: stop. A tail matters because our
image writes there: its first boot runs `sgdisk -e`, which moves the backup partition table to
the end of the device
([B: superbird-provision.sh#L31-L33](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-provision/files/superbird-provision.sh#L31-L33)).
Without a tail those sectors are the end of stock `data`, which the backup has.

### Method B (use first): copy from the running Debian system `(guess)`

The device runs the Debian kiosk now, with SSH. Linux can read the same sectors with
`dd`, and the output can go straight down the SSH connection into a file on the PC, so
none of the copies is saved on the eMMC.

Run these from **Git Bash or WSL, not PowerShell**, even though `docs/setup-device.md`
uses PowerShell for everything else: older PowerShell versions treat a program's output
as text and re-encode it, which corrupts a binary file without any error.

**First set up a login that asks for no password.** `docs/setup-device.md` step 10 uses a
password, and each copy below logs in twice: a password prompt would swallow the next pasted
lines, and `ssh -n` does not prevent the prompt. Replace the placeholders and run these one
at a time (if you have no SSH key yet, run `ssh-keygen -t ed25519` before them, and leave the
passphrase empty or load the key into `ssh-agent`; Git Bash and WSL keep separate keys):

```
port=<port>; dev=<user>@<device>
ssh-copy-id -p "$port" "$dev"        # once; asks for the password
ssh -n -o BatchMode=yes -p "$port" "$dev" true && echo "login OK"    # must print: login OK
```

If it does not print `login OK`, stop. `ssh-copy-id` is one small write to the running
system: it adds one line to a file in that user's home folder, in the kiosk's own file
system. That is acceptable because it is outside every area copied here, and the kiosk can be
installed again. No other command here writes to the device on purpose. The running system
still writes its own logs inside its file systems; none of the areas copied here is one of
those.

Then, in the same window, confirm the device names and record the sizes (checklist step 3):

```
export MSYS_NO_PATHCONV=1         # keeps Git Bash from rewriting /dev paths; harmless in WSL
ssh -n -p "$port" "$dev" "ls -l /dev/mmcblk*"
ssh -n -p "$port" "$dev" "cat /sys/block/mmcblk0boot0/size"     # 4096 = 2 MiB, 8192 = 4 MiB
ssh -n -p "$port" "$dev" "cat /sys/block/mmcblk0boot1/size"     # the same
ssh -n -p "$port" "$dev" "cat /sys/block/mmcblk0/size"          # user-area sectors
ssh -n -p "$port" "$dev" "cat /sys/block/mmcblk0/device/name"   # the eMMC part name
```

Expect a whole-disk device (`mmcblk0` below) with `mmcblk0boot0` and `mmcblk0boot1`
beside it. If the names differ, use the ones shown; if the boot devices are missing, stop.
Then, in the same window, from the folder that holds the backups (not inside a backup), paste
this whole block at once. **Change only the line marked `EDIT`**: `boot` is the boot partition
size recorded above, `end` and `size` are the numbers worked out above. The brackets matter:
they make the block stop at the first failure without closing the window. If you see
`syntax error`, a placeholder was left in, and the window may close: open a new one, set
`port`, `dev` and `MSYS_NO_PATHCONV` again, and paste the corrected block.

```
(
boot=<4096 or 8192>; end=<end>; size=<size>        # EDIT
set -euC -o pipefail
trap '[ $? -eq 0 ] || echo "STOPPED: this capture is not usable"' EXIT
[ "$boot" -eq 4096 ] || [ "$boot" -eq 8192 ]
[ "$size" -ge "$end" ]
: "${port:?}" "${dev:?}"
mkdir raw-method-b
cd raw-method-b
run() { ssh -n -o BatchMode=yes -p "$port" "$dev" "$1"; }
grab() {   # file, device, first sector, number of sectors
  run "sudo -n dd if=/dev/$2 bs=512 skip=$3 count=$4" > "$1"
  there=$(run "sudo -n dd if=/dev/$2 bs=512 skip=$3 count=$4 | sha256sum"); there=${there%% *}
  here=$(sha256sum "$1"); here=${here%% *}
  bytes=$(wc -c < "$1")
  if [ "$there" != "$here" ] || [ "$bytes" -ne $(($4 * 512)) ]; then echo "$1 BAD"; exit 1; fi
  echo "$1 OK"
}
grab user-start.raw mmcblk0 0 73728
grab reserved.raw mmcblk0 73728 131072
grab gap-before-env.raw mmcblk0 204800 32768
grab gap-before-fip_a.raw mmcblk0 253952 16384
grab gap-before-fip_b.raw mmcblk0 278528 16384
grab gap-before-logo.raw mmcblk0 303104 16384
grab gap-before-dtbo_a.raw mmcblk0 335872 16384
grab gap-before-dtbo_b.raw mmcblk0 360448 16384
grab gap-before-vbmeta_a.raw mmcblk0 385024 16384
grab gap-before-vbmeta_b.raw mmcblk0 403456 16384
grab gap-before-boot_a.raw mmcblk0 421888 16384
grab gap-before-boot_b.raw mmcblk0 471040 16384
grab gap-before-system_a.raw mmcblk0 520192 16384
grab gap-before-system_b.raw mmcblk0 1593432 16384
grab gap-before-misc.raw mmcblk0 2666672 16384
grab gap-before-settings.raw mmcblk0 2699440 16384
grab gap-before-data.raw mmcblk0 3240112 16384
if [ "$size" -gt "$end" ]; then grab gap-tail.raw mmcblk0 "$end" $((size - end)); fi
grab boot0.raw mmcblk0boot0 0 "$boot"
grab boot1.raw mmcblk0boot1 0 "$boot"
sha256sum *.raw > SHA256SUMS
echo "ALL OK"
)
```

The capture is good only if the last line is `ALL OK`. Each `OK` means the size is right and a
second read, hashed on the device, gave the same bytes. If the block ends with `STOPPED`, the
set is incomplete. To retry, rename the folder (`mv raw-method-b raw-method-b-failed`) and
paste the block again; it refuses to use a folder that exists, and never overwrites a file. If
it stops twice at the same file, stop and ask.

**Do not type or edit the `dd` lines by hand.** Nothing in this setup would catch a mistake: the
login can run `sudo`, so an `of=` typed into one of them would write to the eMMC at once. The
protection is that the commands come from this block unedited. `-n` is there only so that
`ssh` does not read the rest of the pasted text. Never add `-t`: a terminal in the path changes
the bytes. `<port>` is the SSH port from `docs/setup-device.md`. `dd`'s own summary goes to the
screen, not into the file.

`sudo -n` should work: the upstream kiosk image lets its user run `sudo` without a password
([superbird-debian-kiosk: build_images.py#L394-L395](https://github.com/bishopdynamics/superbird-debian-kiosk/blob/9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f/build_images.py#L394-L395)).
If it says a password is required, stop and ask rather than working around it.

Not checked: whether the kiosk's vendor kernel shows the boot devices and these files,
and whether it guards the key area the way the vendor U-Boot does. If a read fails, or the
key area (bytes 16,384 to 278,527 of `reserved.raw`) comes back as only zeros, write that
down. Method A alone does not make up for it (see "How to verify the copies"). Do not
install anything on the device for this and do not write the copies to its storage.

### Which boot partition the ROM uses (EXT_CSD byte 179)

This byte holds two separate things
([UB: include/mmc.h#L235-L237](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/mmc.h#L235-L237)):

- bits 5 to 3, the boot selection: which partition the ROM starts from. Expect 2, `boot1`;
- bits 2 to 0, the access bits: which area is selected for reads and writes right now
  (0 user area, 1 `boot0`, 2 `boot1`). They change with every switch.

Bit 6 is a boot acknowledge flag; upstream's reading has it at 0. So, with `boot1` as the
boot selection:

| Selected right now | Whole byte |
| --- | --- |
| user area (after `mmc dev 1 0`, or a power cycle) | `0x10` |
| `boot0` (after `mmc dev 1 1`) | `0x11` |
| `boot1` (after `mmc dev 1 2`) | `0x12` |

Upstream's `0x11` ([FT: docs/emmc-layout.md#L38-L40](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L38-L40)) is
the middle row: it was read with `boot0` selected. Do not expect `0x11` as such. Check the
two groups apart: `(value >> 3) & 7` must be 2 whatever is selected, and `value & 7` only
says what is selected. **If the boot selection is not 2, stop and do not flash.** Section 4
assumes the ROM starts from `boot1`, and so do the first-stage comparisons: with 1 the ROM
would start `boot0`, with 7 the user area, and `boot1.raw` would be the wrong file to compare.

**It cannot be read over USB in burn mode.** `amlmmc ext_csd 1 179` prints the value on the
device's serial console; the USB answer is only `success` or `failed`
([UB: common/cmd_aml_mmc.c#L1333-L1338](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L1333-L1338),
[UB: optimus_transform.c#L519-L534](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/usb/gadget/v2_burning/v2_usb_tool/optimus_transform.c#L519-L534),
[S: superbird_tool.py#L242-L245](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L242-L245)). **The same command with a
third number writes that byte**, any byte from 0 to 191
([S: uboot-command-reference.txt#L145](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/uboot-command-reference.txt#L145),
[UB: common/cmd_aml_mmc.c#L1341-L1372](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L1341-L1372)). Do not use it.

Read it from Linux instead. The kernel can show all 512 bytes as hex digits in a debug file
that only root can read
([K: drivers/mmc/core/block.c#L3135-L3137, #L3194](https://github.com/gregkh/linux/blob/bff90486aa66dbad83a0777f3c17e34fcf26a3e5/drivers/mmc/core/block.c#L3135-L3137)),
so byte 179 is characters 359 and 360 `(guess: read in a newer kernel than the kiosk's; the
file may be missing there)`:

```
ssh -n -p "$port" "$dev" "sudo -n sh -c 'cat /sys/kernel/debug/mmc*/mmc*/ext_csd'" | cut -c359-360
```

If the file is not there, the boot selection of this unit is **not established**; that
upstream found `boot1` on shipped devices is no proof for this one. Then the first-stage check
may be relied on only if `boot0.raw` and `boot1.raw` both hold the same first stage, so that it
does not matter which of the two the ROM uses (verification step 5). Record "boot selection
not read on this unit" next to the copies.

### Method A (second, as the cross-check): burn mode, raw reads into RAM, then RAM to a file `(guess)`

This is `flash_boot_partition.py` turned around. That script selects a hardware
partition with `mmc dev 1 <n>`, uses RAM at `0x13000000` as a staging area, and ends by
selecting the user area again
([FT: python/flash_boot_partition.py#L60, #L195-L203](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L195-L203);
`mmc dev 1 <N>` is documented in
[FT: docs/emmc-layout.md#L13](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L13),
and "use raw `mmc dev` + `mmc read/write`" in
[FT: docs/flash-howto.md#L253-L256](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md#L253-L256)).
`superbird-tool`'s slow dump path already does "read into RAM, then read RAM out" with
pyamlboot's `readSimpleMemory`
([S: superbird_device.py#L389-L398, #L784-L786](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L389-L398)).

Device commands, in order, each `mmc read` followed by reading that RAM range out to the
file. Sectors and counts are hex here, as in the table above:

```
mmc dev 1 0                      select the user area
amlmmc key                       RAM flag; without it the read across the key area is refused
mmc read 0x13000000 <lba> <n>    in chunks of at most 0x1000 sectors (2 MiB):
                                   0x0     to 0x11FFF   -> user-start.raw (36 MiB)
                                   0x12000 to 0x31FFF   -> reserved.raw (64 MiB)
                                   each gap in the table -> its own file (128 MiB in all),
                                   and gap-tail.raw if there is a tail
mmc dev 1 1                      select boot0
mmc read 0x13000000 0 0x1000     -> boot0.raw (2 MiB); then 0x1000 more from 0x1000 if the part is 4 MiB
mmc dev 1 2                      select boot1
mmc read 0x13000000 0 0x1000     -> boot1.raw; same
mmc dev 1 0                      always end on the user area
```

The files go into `raw-method-a`, a new folder. Then unplug the device for ten seconds: the
key guard may still be off, and the access bits may still point at a boot partition if the
script stopped early.

Notes:

- None of these commands is a write command, but see the section above: the session is
  not strictly read-only.
- Send `amlmmc key` after `mmc dev 1 0`, the order flashthing uses
  ([F: lib/src/aml.rs#L1075-L1076](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1075-L1076)). Every `mmc dev` runs the
  vendor's eMMC start-up code again, and that code clears the flag
  ([UB: common/cmd_mmc.c#L97-L110, #L423](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_mmc.c#L97-L110),
  [UB: drivers/mmc/mmc.c#L1882-L1894](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L1882-L1894)).
- Boot partition size: take it from the Linux files in method B. In burn mode, a read
  past the end is refused
  ([UB: drivers/mmc/mmc.c#L319-L325](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L319-L325)); over USB that shows
  only as `failed`. Either size is fine for the flash: our 2 MiB boot image
  is exactly 4096 sectors and fits both
  ([FT: docs/flash-howto.md#L210-L219](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md#L210-L219)).
  The size only tells us how long `boot0.raw` and `boot1.raw` must be.
- **No tool does this yet.** It needs a new script, and on Windows it also needs the
  burn-mode handshake that only our wrapper has. That wrapper refuses everything but
  `--find_device`, `--dump_device`, `--dump_partition` and help
  ([`READ_ONLY_COMMANDS` and the check that enforces it](../../tools/superbird/windows_fix.py)),
  so the list has to change too. Write the script read-only (no `mmc write`, `mmc
  erase`, `amlmmc` write or erase, `ext_csd`, `store`, `efuse` or
  `env` command anywhere in it). It must stop on any answer that is not `success`, and
  refuse to write into a folder that already exists. It should also be able to read back only
  the areas (e1) writes, `env` included (sectors 237568 to 253951, `0x3a000` and `0x4000`; see
  section 6). Review it and the list change in a
  PR, and have a person run it. **Until it has run and agrees with method B, there is no
  checked copy, and no flash.**
- At the speed upstream measured for this path, about 545 KB/s, the roughly 232 MiB take
  about seven and a half minutes
  ([S: Readme.md#L51-L52](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L51-L52)).

### How to verify the copies

Reading twice with the same method is not enough. If `mmc read` fails quietly, the RAM
still holds the previous chunk, and two runs would agree on the same wrong bytes
(`superbird-tool` ignores failed device commands, see
[nocturne-flash.md](nocturne-flash.md)). So:

1. Method B: the file on the PC and the second read hashed on the device agree (`grab` says
   `OK`). That alone proves the transfer, not the storage read.
2. Method A, once, after method B, into its own folder. Then, from the folder that holds both,
   paste this whole block, changing only the line marked `EDIT` (the same numbers as before).
   It checks every expected file by name and size, in both folders:

   ```
   (
   boot=<4096 or 8192>; end=<end>; size=<size>        # EDIT
   set -eu -o pipefail
   trap '[ $? -eq 0 ] || echo "STOP: do not flash"' EXIT
   A=raw-method-a; B=raw-method-b; n=0
   sizes() {   # file, number of sectors
     for d in "$A" "$B"; do
       bytes=$(wc -c < "$d/$1")
       if [ "$bytes" -ne $(($2 * 512)) ]; then echo "$d/$1 has the wrong size"; exit 1; fi
     done
     n=$((n + 1))
   }
   check() { sizes "$1" "$2"; cmp "$A/$1" "$B/$1"; echo "$1 same"; }
   piece() { cmp -i "$2" -n "$3" "$A/reserved.raw" "$B/reserved.raw"; echo "reserved: $1 same"; }
   (cd "$B" && sha256sum -c --quiet SHA256SUMS)
   sizes reserved.raw 131072
   piece "partition table" 0 16384
   piece "key area" 16384 262144
   piece "rest, part 1" 278528 2867200
   piece "rest, part 2" 3276800 3014656
   piece "rest, part 3" 6422528 917504
   piece "rest, part 4" 7471104 59637760
   for p in 3145728 6291456 7340032; do
     cmp -s -i $p -n 131072 "$A/reserved.raw" "$B/reserved.raw" || echo "NOTE: test pattern at $p differs"
   done
   check user-start.raw 73728
   check gap-before-env.raw 32768
   check gap-before-fip_a.raw 16384
   check gap-before-fip_b.raw 16384
   check gap-before-logo.raw 16384
   check gap-before-dtbo_a.raw 16384
   check gap-before-dtbo_b.raw 16384
   check gap-before-vbmeta_a.raw 16384
   check gap-before-vbmeta_b.raw 16384
   check gap-before-boot_a.raw 16384
   check gap-before-boot_b.raw 16384
   check gap-before-system_a.raw 16384
   check gap-before-system_b.raw 16384
   check gap-before-misc.raw 16384
   check gap-before-settings.raw 16384
   check gap-before-data.raw 16384
   if [ "$size" -gt "$end" ]; then check gap-tail.raw $((size - end)); fi
   check boot0.raw "$boot"
   check boot1.raw "$boot"
   for d in "$A" "$B"; do
     set -- "$d"/*.raw
     if [ $# -ne $n ]; then echo "$d holds unexpected files"; exit 1; fi
   done
   echo "BOTH CAPTURES AGREE"
   )
   ```

   Two different methods that agree is the real proof. **Without the last line, `BOTH CAPTURES
   AGREE`, do not flash.** Above all if the key area is not the same, or either method could
   not read it: it may hold device keys, this would be their only copy, and one method alone
   is not enough for it, whichever one it is.
   The only difference the block lets pass, with a `NOTE`, is in the three test patterns at 3,
   6 and 7 MiB of `reserved` (128 KiB each,
   [UB: include/emmc_partitions.h#L94-L110](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/emmc_partitions.h#L94-L110)), which
   the vendor program rewrites at start-up if their checksum is wrong (see above). Then keep
   both sets, treat method B's as the older state, and write it down. A changed partition
   table has the same possible cause, but it is a stop: later writes by name go where the
   table says (section 6).
3. `reserved.raw` must start with the bytes `MPT` followed by the version text
   `01.00.00` ([FT: docs/emmc-layout.md#L118-L122](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L118-L122)).
4. `boot0.raw` and `boot1.raw` should be identical to each other in their first 2 MiB,
   because the vendor writes the same image to both
   ([FT: docs/emmc-layout.md#L35-L37](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L35-L37)). `(guess)` for this
   device, whose history we do not fully know. Write down whether they are: it decides how
   they may be restored alone (section 6).
5. **Find out what the ROM starts, and what `bootloader.dump` is.** First settle which
   partition the ROM uses ("Which boot partition the ROM uses", above). The 64 KiB from byte
   512 of that partition's copy must be byte-identical to the first 64 KiB of the owner's
   `bootloader.dump`, and to the 64 KiB from byte 512 of our `superbird-boot.bin`. With the
   boot selection read as `boot1`, that copy is `boot1.raw`. If the selection could not be read,
   `boot0.raw` must pass the same test too. **If any of these fails, stop and do not flash:**
   check B then compared with the wrong thing, and our flash could change the first stage the
   ROM starts.
   **Compare against the owner's files, not against Terbium's pinned hash**: that hash
   is of a different first stage (section 2).

   ```
   (
   boot=<4096 or 8192>; dump="<backup>/bootloader.dump"; ours="<our folder>/superbird-boot.bin"   # EDIT; forward slashes, e.g. C:/folder
   set -eu
   trap '[ $? -eq 0 ] || echo "STOP: do not flash"' EXIT
   bytes=$(wc -c < "$dump")
   if [ "$bytes" -ne 2097152 ]; then echo "bootloader.dump has the wrong size: $bytes bytes, not 2097152"; exit 1; fi
   cmp -i 512:0   -n 65536 raw-method-b/boot1.raw "$dump"
   cmp -i 512:512 -n 65536 raw-method-b/boot1.raw "$ours"
   echo "first stage in boot1: same as the dump and our boot file"
   if cmp -i 512:512 -n 65536 raw-method-b/boot0.raw raw-method-b/boot1.raw; then
     echo "first stage in boot0: the same"
   else
     echo "first stage in boot0: DIFFERENT. Go on only if the boot selection was read as boot1"
   fi
   if [ "$boot" -eq 8192 ]; then n=2097152; else n=2096640; fi
   found=no
   if cmp -s -i 512:0 -n $n raw-method-b/boot1.raw "$dump"; then echo "dump matches boot1"; found=yes; fi
   if cmp -s -i 512:0 -n 2097152 raw-method-b/user-start.raw "$dump"; then echo "dump matches the user area"; found=yes; fi
   [ $found = yes ]
   echo "FIRST STAGE CHECKED (if boot0 was reported DIFFERENT above, read that line again)"
   )
   ```

   The two "dump matches" lines say which area the dump came from; both may appear. By the
   vendor source, a 4 MiB part must match `boot1` and a 2 MiB part must match the user area.
   (On a 2 MiB part `boot1.raw` ends 512 bytes before the dump does, so the last 512 bytes are
   compared only with the user area.) The other one not matching is no fault in the copies.
6. The files must differ from each other in the expected way: a `reserved.raw` or
   `user-start.raw` that hashes the same as a boot file means a stale read. Gap files that
   are all zeros may well be identical to each other.

What each proves: 1 and 2 prove the bytes are stable and really came from storage. 3 to
5 prove they are the right areas. None proves a restore of them works.

## 2. How people go back to stock

| Route | Writes | Needs | After our flash? | Upstream test |
| --- | --- | --- | --- | --- |
| Terbium "Factory Reset to Spotify" archive, stock 8.2.5, run by `flashthing-cli` | 20 raw writes, listed below: recovery image at sector 0, every stock partition by sector, zeroed `settings` and `data`, the stock partition table, a stock bootloader to the user area, `boot0` and `boot1` | nothing on the device: all raw sectors | yes by design, **but its first stage is not the one on this unit's eMMC (it runs over USB, check O)** | over fastboot: yes. Over burn mode: not stated |
| `flashthing-cli --stock <dump folder>` in burn mode | each partition by name, then env | the stock partition table | probably not by itself | not stated |
| `flashthing-cli --unbrick` in burn mode | a bundled recovery image from sector 0, over the table, key area and our image | nothing | yes (raw), but **not for us**: it overwrites the owner's `reserved` with generic bytes and the flag wins over every other argument (section 4) | PR #4 gives a burn-mode timing for it, no pass mark |
| A restore folder of the owner's own copies, run by `flashthing-cli` | `user-start.raw` at sector 0, `reserved.raw` at sector 73728, `env.dump` at sector 237568, `boot0.raw`, `boot1.raw` | the raw copies from section 1, and the backup's `env.dump` | yes (raw), then `--restore_device` | none: our assembly (section 6) |
| `superbird-tool --restore_device <folder>` | the first 64 KiB of `env`, the other named partitions, bootloader | the stock partition table | no, until the table is back | proven by this project on this device in the stock layout, with `bootloader.dump` left out: all 17 files read back identical, 2026-12-20 |
| `flash_boot_partition.py stock` | a stock image to `boot0` and `boot1` only | burn mode | yes (raw, separate hardware partitions) | "the proven flash path" |

Details:

- **Nocturne's own instruction** is one line: "Use a tool of your choice
  (`flashthing-cli` with stock firmware, or Terbium for the old Buildroot path) to flash
  stock or a different firmware"
  ([N: README.md#L68-L70](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/README.md#L68-L70)).
  yocto-superbird's README documents flashing only, no way back
  ([B: README.md#L62-L71](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/README.md#L62-L71)).
  Neither repo has a stock-restore script at the pinned commits. We do not suggest
  Terbium itself as a tool: its runner defaults to fastboot
  ([nocturne-flash.md](nocturne-flash.md)), which AGENTS.md rule 3 bans.
- **The factory reset archive.** Terbium's default manifest offers "Factory Reset to
  Spotify", version 8.2.5, with a download address, size 297,850,536 bytes and SHA-256
  `e7496a7faa091719de1f27c18abdac1366ffac722dfbc47ebeed84a40a51ec99`
  ([T: static/manifests/default.json#L7, #L36-L43](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/static/manifests/default.json#L36-L43)).
  The archive itself was not downloaded or opened. Only its `meta.json` is in the
  repository.
- **Tested how.** The pull request that added the fastboot transport reports: "full
  stock 8.2.5 restore: twice, incl. from an all-zero eMMC", "bootloader restore: from an
  all-zero eMMC, both hwparts", and `unbrick`, each confirmed by a cold power cycle.
  That table is for the **fastboot** transport
  ([flashthing PR #4](https://github.com/JoeyEamigh/flashthing/pull/4), web).
  Fastboot is banned here by AGENTS.md rule 3, so we do not use that transport. The
  burn-mode alternative is the same archive through `flashthing-cli` with no flags. It
  sends the same kind of raw `mmc write` commands a Nocturne install sends
  ([F: lib/src/aml.rs#L1023-L1053, #L1056-L1153](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1023-L1053)).
  That this archive was run over burn mode is not stated anywhere we read. `(guess)`
  that it works.
- **Why the name-based routes fail first.** `--stock` starts with `amlmmc part 1` and
  then writes by partition name
  ([F: lib/resources/stock-meta.json#L10](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/resources/stock-meta.json#L10),
  [F: lib/src/aml.rs#L1268-L1287](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1268-L1287)).
  The vendor program builds its name table from the table in `reserved` or from a device
  tree; with neither it reports "no LPT source" and name lookups fail
  ([UB: drivers/mmc/aml_emmc_partition.c#L1254-L1288](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/aml_emmc_partition.c#L1254-L1288),
  [FT: docs/flash-howto.md#L253-L256](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md#L253-L256)). `(guess)`
- **`flash_boot_partition.py stock`** builds a stock boot image and writes it to both
  boot partitions. By default it uses `stock.bootloader.bin`, shipped in that repo and
  described as "common stock firmware, identical across units"; `--stock-bootloader`
  makes it use the owner's own dump instead, and `--dry-run -o <file>` builds the image
  on the PC without touching a device
  ([FT: README.md#L138-L144, #L208-L222](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/README.md#L138-L144),
  [FT: docs/flash-howto.md#L163-L172](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md#L163-L172),
  [FT: python/flash_boot_partition.py#L139-L146, #L214-L229](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L139-L146)).
  It stops with an error if the device answers "fail"
  ([FT: python/flash_boot_partition.py#L183-L189](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L183-L189)).
  For this unit, always pass the owner's `bootloader.dump`, and only once its first stage has
  been matched against `boot1.raw` (section 1).
  **The script does not start burn mode itself**: the device must already be in it
  ([FT: docs/flash-howto.md#L163-L172](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md#L163-L172)). On Windows that
  means the small `windows_fix.py` read from `docs/setup-device.md` step 6 first, in the same
  session `(guess: not tried with this script)`. This goes for every use of it in this document.
- **Other stock images.** yocto-superbird keeps a stock `bootloader.dump` and two FIP
  dumps in its tree with pinned hashes
  ([B: superbird-stock-firmware.bb#L14-L16](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-stock-firmware/superbird-stock-firmware.bb#L14-L16)).
  Community guides point to thingify.tools for full stock dump folders to use with
  `--restore_device` (web search results only, pages not opened).

### The first-stage mismatch (mostly answered; it concerns Terbium's archive only)

What the build script does. It reads Terbium's own `firmware/stock/bootloader.dump`,
builds a 2 MiB image as "512-byte info sector, then the first 2 MiB minus 512 bytes of
that dump", hashes bytes 512 to 66047 of the result, and throws an error unless the hash
is `d6aad144ea090e425a986dbd174a605d80d5768410ba4039e3d160497ca93049`
([T: scripts/build-stock-archive.mjs#L22-L27, #L75-L92](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/scripts/build-stock-archive.mjs#L75-L92)).
That is bytes 0 to 65535 of Terbium's `bootloader.dump`, which is its 8.2.5 capture and
is not published in the repository. So a published archive, if it was built by this
script, carries a first stage with exactly that hash.

What check B found. We hashed the same byte range of two files: bytes 512 to 66047 of
our `superbird-boot.bin`, and the first 64 KiB of the owner's `bootloader.dump`. The two
are identical to each other. Neither hashes to Terbium's value. The method matched; the
input did not.

What is known:

- The first stage in the owner's `bootloader.dump` is the one fip-tools ships: our build
  takes its first stage from fip-tools' `stock.bootloader.bin`
  ([B: superbird-uboot_git.bb#L28-L31](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L28-L31)),
  and that came out byte-identical to the owner's dump. That `boot1` holds it too is to be
  confirmed (section 1).
- Terbium's 8.2.5 capture has a different first 64 KiB, unless our hash run was wrong.
  The likeliest reason is the firmware version: the owner's backup is 8.9.2 (check P),
  and an update may have shipped a new first stage `(guess)`.
- The tools that start burn mode all send the same 64 KiB first stage over USB.
  `superbird-tool` sends `images/superbird.bl2.encrypted.bin` every time it enters burn
  mode
  ([S: superbird_device.py#L154-L163](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L154-L163)),
  and this unit has accepted it in every backup session. The GitHub tree listings,
  re-read for this revision, show that file at 65,536 bytes with git object ID
  `0c5d489f772c3a64ac1f06b69996aa09373c640b`, the same object as flashthing's
  `lib/resources/superbird.bl2.encrypted.bin` and fip-tools'
  `fip-tool/superbird.bl2.encrypted.bin` at the pinned commits.
- The ROM checks the first stage with RSA against a public-key hash burned into the
  chip's fuses; upstream lists the first stage as the one piece that cannot be replaced
  ([FT: docs/secure-boot.md#L11-L19](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/secure-boot.md#L11-L19)).
  A first stage with one flipped byte, sent over USB, was refused with `CHK:21` and the
  ROM stayed in USB mode
  ([FT: docs/secure-boot.md#L23-L31](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/secure-boot.md#L23-L31)).
- The memory timings that run are compiled into the first stage
  ([FT: docs/emmc-layout.md#L91-L97](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L91-L97)).

What is not known:

- **Whether there are several stock first-stage variants.** No source we read lists
  any. fip-tools says the stock bootloader is "identical across units". The flashthing
  pull request says first-stage bytes "differ per signing key" (PR #4, web), in a
  sentence about detecting image layout, without saying Car Things shipped with more
  than one key. Our mismatch shows two different 64 KiB blobs: 65,267 of 65,536
  bytes differ (check O). Whether they differ by build or by key is not known.
- **Whether this unit's ROM accepts Terbium's first stage from the eMMC.** Over USB it
  does (check O). The eMMC path should check the same fused key hash `(guess)`. The pull request reports the 8.2.5
  restore booting on its author's hardware, not on a unit known to carry our first
  stage.
- **What happens with a refused first stage sitting in both boot partitions.**
  Upstream's table says the ROM drops to USB mode
  ([FT: docs/emmc-layout.md#L144-L157](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L144-L157));
  the test behind it sent the bad first stage over USB, not from eMMC. `(guess)` that
  the result is the same. USB mode with the buttons held does not depend on it.

How to explain it, PC only (checklist step 2):

1. Repeat the hash of the first 64 KiB of the owner's `bootloader.dump` to rule out a
   mistake in the first run.
2. Hash the first stage this unit already accepts over USB: `sha256sum
   images/superbird.bl2.encrypted.bin` in the owner's `superbird-tool` folder (the whole
   file is the 64 KiB), plus `git hash-object` on it, which should print `0c5d489f...`.
   Compare the SHA-256 with Terbium's `d6aad144...3049` and with the owner's first
   64 KiB. Then `head -c 65536 bootloader.dump | git hash-object --stdin` on the owner's
   dump and compare with `0c5d489f...`. Reading the answers assumes the USB file has
   the same form as a first stage on the eMMC, not a USB-only variant `(guess)`.
   **Result (2026-12-21): the USB file equals Terbium's value and not the owner's dump**,
   and its git object is `0c5d489f...`. What each outcome would mean:
   - If the USB file equals Terbium's value, this unit's ROM has already accepted
     Terbium's first stage over USB; the eMMC path checks the same key `(guess)`. The
     owner's dump then holds a different first stage, which this unit also starts from the
     eMMC if `boot1.raw` confirms it (section 1).
   - If the USB file equals the owner's dump and not Terbium's, Terbium's first stage is
     one this unit has never been shown to accept.
   - If it equals neither, there are at least three variants; treat every first stage
     except the owner's own as unproven on this unit.
3. Which stock firmware version the owner's backup holds: 8.9.2, from
   `/etc/superbird/version` in both system slots (check P). A version other than 8.2.5
   explains the mismatch without anything being wrong `(guess)`.
4. Compare the owner's 2 MiB `bootloader.dump` with the first 2 MiB of fip-tools'
   `stock.bootloader.bin`. Identical means the owner's whole stock bootloader is the
   common one, not only its first stage.
5. Only if the archive was downloaded (checklist step 6): compare bytes 512 to 66047 of
   its `stock-boot-partition.bin` with the owner's first 64 KiB and count the differing
   bytes and where they sit. A handful at the end of the slot suggests padding or a
   trailer. Most of the bytes means a different build or key, **or the same bytes at a
   different position**: before concluding that, search the whole file for the owner's
   64 KiB (and for its first 512 bytes) at every offset, since a shift by one 512-byte
   sector would make every byte look different.

What to do with the answer:

- None of this changes the owner's way back, which writes only the owner's bytes.
- If step 5 shows the archive's first stage is byte-identical to the owner's after all,
  only the burn-mode question remains.
- Check O shows it differs. It runs over USB here, but starting from the eMMC is unproven,
  so prefer (b2) and use the archive as shipped only as a last resort. For (b2), use a
  copy of the archive folder in which `stock-boot-partition.bin` is replaced by an image
  built from the owner's `bootloader.dump` (`flash_boot_partition.py stock
  --stock-bootloader <owner's dump> --dry-run -o stock-boot-partition.bin`), or drop
  the archive's last three steps and write the boot partitions afterwards with
  `flash_boot_partition.py stock --stock-bootloader <owner's dump>`. Both are `(guess)`:
  the owner's stock bootloader with Terbium's 8.2.5 partitions is a combination nobody
  reports testing. The recovery image in step 1 of the archive also carries a
  bootloader copy for the user area, which was not opened.

### The archive's steps

The manifest is metadata version 2 with three step types, `log`, `writeUserArea` and
`writeBootPartition`
([T: firmware/stock/meta.json#L7-L108](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/firmware/stock/meta.json#L7-L108)),
all of which flashthing's burn-mode runner handles
([F: lib/src/flash.rs#L99-L102](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/flash.rs#L99-L102)).
It has no `bulkcmd` step and needs none: flashthing sends `amlmmc key` itself before
every user-area write
([F: lib/src/aml.rs#L1075-L1076](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1075-L1076)).
File sizes are known only where the build script fixes them. "Room" is the stock
partition size from
[F: lib/src/partitions.rs#L21-L111](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L21-L111).

| # | Step | File | Target (user area unless said) | Size |
| --- | --- | --- | --- | --- |
| 1 | writeUserArea | `unbrick.bin` | sector 0 | 64,000,000 bytes, fixed by the script: sectors 0 to 124,999. Covers the bootloader area and the first 25 MiB of `reserved`, key area included |
| 2 | writeUserArea | `env.dump` | 237568 (`env`) | room 8 MiB |
| 3, 4 | writeUserArea | `fip_a.dump`, `fip_b.dump` | 270336, 294912 | room 4 MiB each |
| 5 | writeUserArea | `logo.dump` | 319488 | room 8 MiB |
| 6, 7 | writeUserArea | `dtbo_a.dump`, `dtbo_b.dump` | 352256, 376832 | room 4 MiB each |
| 8, 9 | writeUserArea | `vbmeta_a.dump`, `vbmeta_b.dump` | 401408, 419840 | room 1 MiB each |
| 10, 11 | writeUserArea | `boot_a.dump`, `boot_b.dump` | 438272, 487424 | room 16 MiB each |
| 12, 13 | writeUserArea | `system_a.dump`, `system_b.dump` | 536576, 1609816 | room 1,056,856 sectors, 541,110,272 bytes each (about 516.04 MiB, not a whole number) |
| 14 | writeUserArea | `misc.dump` | 2683056 | room 8 MiB |
| 15 | writeUserArea, **sparse** | `zero-settings.bin` | 2715824 (`settings`) | room 256 MiB |
| 16 | writeUserArea, **sparse** | `zero-data.bin` | 3256496 (`data`) | room 4,476,752 sectors (2.13 GiB), or 4,378,448 on some devices |
| 17 | writeUserArea | `mpt.bin` | 73728 (start of `reserved`) | not in repo |
| 18 | writeUserArea | `stock-boot-partition.bin` | sector 0 | 2,097,152 bytes |
| 19 | writeBootPartition | `stock-boot-partition.bin` | `boot0`, sector 0 | 2,097,152 bytes |
| 20 | writeBootPartition | `stock-boot-partition.bin` | `boot1`, sector 0 | 2,097,152 bytes |

Four `log` steps sit between these. The script enforces that step 18 comes after step 1,
that both boot partitions get the same file, and that the bare `bootloader.dump` is
never written
([T: scripts/build-stock-archive.mjs#L141-L180](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/scripts/build-stock-archive.mjs#L141-L180)).

Three more things to settle before relying on it over burn mode:

- **Steps 15 and 16 are sparse.** Each sends one `mmc erase` with flashthing's 10
  second limit (section 4). If `zero-data.bin` fills its partition, step 16 erases more
  sectors than the erase that timed out in issue #5. Use the copy with both flags off;
  step 16 then writes about 2 GiB of zeros, several minutes `(guess)`.
- **`zero-data.bin` against this device's size.** Some devices have the smaller `data`
  partition
  ([F: lib/src/partitions.rs#L107-L111](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L107-L111)).
  If the file is the large size and the device is the small one, the write runs past
  the end and fails. Compare `3256496 + (size of zero-data.bin / 512)` with the
  user-area sector count recorded in checklist step 3.
  The other way round is quieter: a file for the small size (4,378,448 sectors) on a large
  device (4,476,752) succeeds and leaves the last 98,304 sectors (48 MiB) with our image's
  bytes. So the file must be exactly the size of this device's `data` partition, which is the
  size of the backup's `data` file: 2,292,097,024 or 2,241,765,376 bytes. If it is not, make
  one of the right size in the copy of the archive (`head -c <bytes> /dev/zero >
  zero-data.bin`).
- **Exact sizes for every payload.** flashthing does not check them. For a user-area write it
  counts whole sectors and rounds down, so the last bytes of a file that is not a multiple of
  512 are never written, without an error
  ([F: lib/src/aml.rs#L1101-L1129](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1101-L1129)). A file larger than its
  room runs into what follows; a smaller one leaves our image's bytes behind it. Before using
  the archive, check that every payload is a multiple of 512 bytes, that `unbrick.bin` is
  64,000,000 bytes and `stock-boot-partition.bin` 2,097,152, that `mpt.bin` is at most
  67,108,864, and that each partition file is exactly:

  | Files | Bytes |
  | --- | --- |
  | `env.dump`, `logo.dump`, `misc.dump` | 8,388,608 |
  | `fip_a.dump`, `fip_b.dump`, `dtbo_a.dump`, `dtbo_b.dump` | 4,194,304 |
  | `vbmeta_a.dump`, `vbmeta_b.dump` | 1,048,576 |
  | `boot_a.dump`, `boot_b.dump` | 16,777,216 |
  | `system_a.dump`, `system_b.dump` | 541,110,272 |
  | `zero-settings.bin` | 268,435,456 |

  A larger file, or one that is not a multiple of 512: do not use the archive. A smaller one:
  stop and find out why before deciding `(guess: full-size dumps are expected, the archive was
  not opened)`.

### A cut during the archive's steps `(guess)`

The whole table is inferred from the step order and the first stage's search order
(section 4). None of it is reported by anyone. It assumes the device starts with our
layout: `boot0` and `boot1` hold our boot image, which has this unit's own first stage
(to be confirmed against `boot1.raw`, section 1).

**Every "buttons 1+4" in this table means a black screen. If a help screen or boot menu appears,
press nothing; unplug and change the cable or port
(section 4, "If a screen appears instead of USB mode").**

| Cut during | State of the device | What it does at next power-on | Recovery |
| --- | --- | --- | --- |
| 1 (`unbrick.bin`) | our partition table and the start of our image overwritten; `boot0`/`boot1` still ours | unpredictable which bootloader copy the first stage finds; nothing complete to start. Black screen or restart loop | buttons 1+4, run the archive again, or our archive |
| 2 to 14 (stock partitions) | stock partitions partly filled; the table is whatever `unbrick.bin` carried (not opened); `boot0`/`boot1` still ours | may start the vendor bootloader and stop on an incomplete system | same |
| 15, 16 (sparse erases) | as above; `settings` or `data` partly erased. This is where a 10 second timeout would hit: the device stops answering until replugged | as above | same, with the `sparse`-off copy |
| 17 (`mpt.bin`) | table partly or fully stock | as above | same |
| 18 (user-area bootloader) | user-area bootloader copy partly or fully the archive's. The ROM takes the first stage from `boot1`, not from here, so the first stage that runs is still this unit's own | may start stock 8.2.5 through the old first stage | same |
| 19 (`boot0`) | `boot0` partly or fully the archive's; `boot1` still ours | ROM uses `boot1`: this unit's own first stage still runs | same |
| 20 (`boot1`) | **the only step that changes the first stage the ROM runs.** Partly written: no valid first stage in `boot1` | ROM goes to USB mode by itself or needs buttons 1+4 | buttons 1+4; write `boot0`/`boot1` from the owner's dump, or run our archive |
| after 20, complete | both boot partitions hold the archive's first stage | if this unit accepts it and it suits the board: stock 8.2.5. If the ROM refuses it: USB mode. If the ROM accepts it but it does not start the board: black screen | buttons 1+4; write `boot0`/`boot1` from the owner's dump (`flash_boot_partition.py stock --stock-bootloader <owner's dump>`, with burn mode already running, section 2), or run our archive, which writes this unit's first stage back |

flashthing does not roll anything back and does not retry a boot-partition write or an
erase (section 4), so each of these states is where the device stays until someone
flashes again.

## 3. Is anything in `reserved`, `boot0` or `boot1` unique to this device?

- **Serial number and Bluetooth address: no, they are in eFuses.** The board layer reads
  both from the chip's eFuse cells at every boot
  ([B: superbird-init.sh#L19-L29](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-init/files/superbird-init.sh#L19-L29),
  [B: meson-g12a-superbird.dts#L356-L379](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-kernel/linux/linux-superbird/meson-g12a-superbird.dts#L356-L379)),
  and the mainline U-Boot reads the serial from eFuse and says it "matches what stock adb
  reports"
  ([SBU: board/amlogic/spotify-carthing/spotify-carthing.c#L36-L48](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L36-L48),
  [SBU: README.md#L36](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/README.md#L36)).
- **`boot0` and `boot1`: upstream says no; our own check leaves a doubt.** Upstream
  calls the stock bootloader image "identical across units" and ships one copy for
  everybody (section 2). The spacer sector in front is rebuilt from constants and the
  first stage does not even read it
  ([FT: docs/emmc-layout.md#L91-L106](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L91-L106)).
  The signing key hash is fused, not stored on eMMC
  ([FT: docs/secure-boot.md#L11-L19](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/secure-boot.md#L11-L19)).
  But Terbium's stock first stage is not the one on this unit's eMMC (section 2), so "one image for
  everybody" is not established. The raw copies and the owner's `bootloader.dump` are
  the bytes to trust for this unit.
- **`reserved`, except the key area: no.** The partition table is the same 18 entries on
  a stock device and the factory reset archive ships one `mpt.bin` for everybody. The
  test patterns are fixed values the vendor program rewrites when missing
  ([UB: include/emmc_partitions.h#L94-L110](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/emmc_partitions.h#L94-L110)). `(guess)`
  The "DDR parameters" are not used: the first stage has its memory timings built in
  ([FT: docs/emmc-layout.md#L91-L97](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L91-L97)).
- **The key area: unknown.** Upstream says only that it "likely holds RPMB or similar
  keys" ([FT: docs/emmc-layout.md#L140-L142](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L140-L142)).
  The stock U-Boot loads "unifykey" at start
  ([UB: board/amlogic/superbird_production/superbird_production.c#L905-L906](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/board/amlogic/superbird_production/superbird_production.c#L905-L906));
  which keys, and whether stock Linux uses any, was not found.
- **What mainline reads from there: nothing.** The new layout has no `reserved`. The
  first stage falls through to the bundle in `boot0` when the table is missing
  ([FT: docs/boot-chain.md#L138-L142](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/boot-chain.md#L138-L142)).
- **What people report after losing it.** The recovery image in the factory reset
  archive is 64,000,000 bytes written from sector 0, so it covers the key area (sectors
  73760 to 74271) with the same bytes on every device. The flashthing pull request
  reports stock 8.2.5 restored twice from an all-zero eMMC and confirmed by a cold power
  cycle (PR #4, web). The one "Bricked" issue on Nocturne's tracker got the answer "flash
  again" and a note about dead backlights; no outcome was posted (issue #33, web). We
  found no report of a function lost after a generic restore. That is absence of
  reports, not proof. We also did not find anyone who checked Spotify login, which no
  longer matters for a discontinued product but is the kind of thing a device key would
  serve. `(guess)`

So: the partition table can be rebuilt from a generic copy, the boot partitions can be
rebuilt from the owner's `bootloader.dump` (once its first stage is matched against
`boot1.raw`, section 1), and the key area is the only part where a
raw copy protects something we cannot otherwise get back. That is why it needs two methods
that agree. The raw `boot0` and `boot1`
copies are the only exact record of what the ROM runs today, which matters more now that
a second stock first stage has turned up.

## 4. Failure analysis of our flash's steps

**How many steps.** The board layer renders four steps: `amlmmc key`, `boot0`, `boot1`,
then the `.wic` at sector 0. It appends a fifth, a `writeUserArea` of `bandaid.ext4` at
the `bandaid` partition's start, only when the build sets
`MAINLINE_FLASHTHING_WITH_BANDAID = "1"`
([B: mainline-flashthing.bbclass#L21, #L83-L95](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L83-L95)).
The default is `"0"` and our image does not set it. The `meta.json` inside our last
built archive was read on the PC: it holds exactly the four steps. Checklist step 7
repeats that reading on the zip that will be flashed. If a fifth step ever appears, the
table below gains one row: a cut during it leaves the boot partitions and the `.wic`
complete and the `bandaid` partition part-written; what the image does with a broken
`bandaid` partition was not read, and the recovery would be the same, buttons 1+4 and
our archive again `(guess)`.

Background facts used below:

- The ROM reads the buttons and USB before it reads any eMMC content. Upstream's table
  says that with both boot partitions wiped, or a first stage that fails its check, it
  lands in USB mode by itself
  ([FT: docs/emmc-layout.md#L144-L157](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L144-L157),
  [FT: docs/secure-boot.md#L23-L31](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/secure-boot.md#L23-L31)).
- The first stage looks for the rest of the bootloader in this order: partition table in
  `reserved` then `fip_a`/`fip_b`; the user-area copy; `boot0`; `boot1` (the last one
  "implied, not directly tested")
  ([FT: docs/boot-chain.md#L12-L65, #L117-L121](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/boot-chain.md#L12-L65)).
- The ROM takes the first stage from `boot1` on shipped devices
  ([FT: docs/emmc-layout.md#L38-L40](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L38-L40)).
- Before the steps, flashthing loads the vendor program into RAM
  ([F: lib/src/aml.rs#L48-L91](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L48-L91)).

**Every "buttons 1+4" in this table means a black screen. If a help screen or boot menu appears,
press nothing; unplug and change the cable or port ("If a screen appears instead of USB mode", below).**

| Cut during | State of the device | What it does at next power-on | Recovery |
| --- | --- | --- | --- |
| Before step 1 (loading the RAM program) | no write command sent (the vendor program may write by itself, section 1) | starts Debian as now | unplug 10 s, start again |
| 1: `amlmmc key` | RAM flag only | starts Debian | start again |
| 2: write `boot0` (one 2 MiB write) | `boot0` partly new; `boot1` and user area untouched | starts Debian: ROM uses `boot1`, first stage finds the old table and `fip_a` `(guess)` | start again |
| 3: write `boot1` | `boot0` new; `boot1` partly written | if the first 64 KiB of `boot1` landed: starts Debian as above. If not: no valid first stage, so the ROM goes to USB mode by itself or needs buttons 1+4 ([FT: docs/boot-chain.md#L131-L134](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/boot-chain.md#L131-L134)) | buttons 1+4, start again; or `flash_boot_partition.py stock --stock-bootloader <owner's dump>` to keep Debian (burn mode must be running first, section 2) |
| Between 3 and 4 | both boot partitions new, user area old | starts Debian: the old table and `fip_a` still win `(guess)` | start again, or `flash_boot_partition.py` as above |
| 4 with `sparse` on, after its erase, before data | most of the first 1.43 GB of the user area erased, including the start of `reserved`. The device may also have stopped answering (the erase timeout below) | first stage falls through to `boot0`, mainline U-Boot starts, finds no partitions, restarts in a loop ([SBU: spotify-carthing.c#L981-L992](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L981-L992)) `(guess)` | buttons 1+4, run our archive again with `sparse` off |
| 4, partway through the image | new table present, partitions partly filled | boot attempts fail; U-Boot counts down tries and swaps between slots a and b forever, which upstream calls "an acceptable soft-brick" ([SBU: spotify-carthing.c#L916-L921](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L916-L921)) | same |
| After 4, first boot | image complete; `data` partition is created at first boot ([B: superbird-provision.sh#L31-L33](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-provision/files/superbird-provision.sh#L31-L33)) | a cut here leaves a half-made partition table entry | buttons 1+4, run our archive again |

Points that matter:

- **USB mode in every state.** Every state above still has the ROM. Upstream's
  statements: "The mask ROM USB Mode path is always available regardless of eMMC state",
  and "Empirically verified by wiping the eMMC user area down to zeros and re-flashing
  everything from USB"
  ([FT: docs/emmc-layout.md#L155-L157](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L155-L157),
  [FT: README.md#L208-L222](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/README.md#L208-L222)).
  Read closely, the verified case is the user-area wipe. The same README says the path
  holds "even with ... corrupted boot0/boot1", but the fip-tools docs record no test of
  that: they call wiping `boot0` "possibly safe but untested" and describe wiping
  `boot1` as dropping to USB mode without marking it as tried
  ([FT: docs/boot-chain.md#L125-L134](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/boot-chain.md#L125-L134)).
  The nearest hardware report is the fastboot pull request's "bootloader restore: from
  an all-zero eMMC, both hwparts" (PR #4, web), which reads as a test with the boot
  partitions zeroed, on its author's unit.
- **The bundle cannot block the ROM.** The ROM only checks the first stage, which we do
  not change: our boot image keeps the stock 64 KiB and replaces what comes after
  ([FT: python/flash_boot_partition.py#L119-L136](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L119-L136)).
  Check B confirmed that the file we built has the first stage of the owner's
  `bootloader.dump`; that this is also what `boot1` holds is to be confirmed against
  `boot1.raw` (section 1). A bundle that hangs is cured by a power
  cycle with the buttons held.
- **The buttons still work with the mainline bootloader in place.** The ROM latches
  "buttons 1+4 held" before U-Boot runs, and U-Boot even shows a help screen if the ROM
  wanted USB but the cable did not answer
  ([SBU: spotify-carthing.c#L340-L394](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L340-L394)).
  That screen also tells us the one soft way USB mode "fails": a bad cable or port, after
  which the ROM just starts from eMMC. Press nothing on it (see "If a screen appears instead
  of USB mode" below).
- **Boot partition size.** Our file is exactly 2,097,152 bytes. flashthing writes
  `bytes / 512` sectors from sector 0
  ([F: lib/src/aml.rs#L1046-L1049](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1046-L1049)),
  which is 4096 and ends on the last sector of a 2 MiB boot partition. Upstream measured
  seven units: 4 MiB on one eMMC make and 2 MiB on the other, and sizes its image for
  the smaller
  ([FT: docs/flash-howto.md#L125-L130, #L210-L219](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md#L210-L219)).
  The user in issue #5 had 4096-sector boot areas and both writes went through (web).
  On a 4 MiB part the second half keeps its old bytes.
- **Which boot partition the chip starts from does not change.** Selecting `boot0` or
  `boot1` for a write changes only the access bits of EXT_CSD byte 179 (section 1).
  Neither our archive nor the factory archive has a step that sets the boot choice.

### How flashthing behaves

- **Transport.** `flashthing-cli <path>` with no flags uses burn mode. Fastboot code
  runs only under `-f`/`--fastboot` or `--console`
  ([F: cli/src/main.rs#L54-L69, #L79-L93, #L115-L119](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/cli/src/main.rs#L115-L119)).
  If the burn-mode path finds the device already showing the mainline FASTBOOT screen,
  it reports the wrong mode and stops; it does not switch transport by itself
  ([F: lib/src/aml.rs#L58-L78](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L58-L78)).
- **Wrong target.** With no path argument the CLI flashes the current folder
  ([F: cli/src/main.rs#L16-L17, #L111-L113](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/cli/src/main.rs#L111-L113)).
  Our build puts an env-only zip next to the full one, with a similar name
  ([B: mainline-flashthing.bbclass#L120-L140](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L120-L140)).
  Two flags have one-letter forms, `-s` (stock dump) and `-f` (fastboot)
  ([F: cli/src/main.rs#L18-L20, #L30-L32](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/cli/src/main.rs#L18-L32)).
  So: always give the full path to a folder or zip whose hash was checked, and no flags.
- **On an error.** Steps run in order and the first error ends the run
  ([F: lib/src/flash.rs#L72-L114](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/flash.rs#L72-L114)).
  A device answer without "success" is an error
  ([F: lib/src/aml.rs#L857-L887](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L857-L887)).
  Only user-area `mmc write` is retried: three attempts in total, five seconds apart
  ([F: lib/src/aml.rs#L1124-L1153](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1124-L1153)).
  Boot-partition writes and the erase are not retried. Nothing is rolled back.
- **Exit status.** The CLI logs "failed to flash device" and then returns normally, so
  the exit status is 0 on failure
  ([F: cli/src/main.rs#L121-L124](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/cli/src/main.rs#L121-L124)).
  Issue #5 saw exactly this (web). Without a final `done!` line the run failed; with it, see
  "No verification" below. The
  `--bulkcmd` path is different: it is handled earlier, prints the device's answer, and
  exits with status 1 if the device is not found or the answer lacks "success"
  ([F: cli/src/main.rs#L95-L110](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/cli/src/main.rs#L95-L110),
  [F: lib/src/aml.rs#L880-L885](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L880-L885)).
  So check D can trust the exit status; a flash cannot.
- **`--unbrick` overrides everything.** The CLI checks it before `--bulkcmd`, before the
  path and before `--fastboot` decides the transport; in burn mode it then writes the
  bundled `unbrick.bin` from sector 0 and ignores the folder it was given
  ([F: cli/src/main.rs#L54-L77](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/cli/src/main.rs#L54-L77),
  [F: lib/src/aml.rs#L1384-L1433](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1384-L1433)).
  That overwrites the partition table, the key area and the start of whatever image is
  there with generic bytes. Never add it to any command in this project: the owner's
  `reserved.raw` does the same job with this unit's own bytes.
- **No verification: `done!` does not prove the bytes landed.** Data goes to the device's
  RAM in 4 KiB USB transfers. The USB layer returns how many bytes each one really sent, and
  flashthing drops that number and moves on
  ([F: lib/src/aml.rs#L361-L378](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L361-L378),
  [F: lib/src/native.rs#L150-L152](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/native.rs#L150-L152)). It then tells the
  device to write that RAM to the eMMC. After a short transfer the device would write
  whatever the RAM held, answer "success", and the run would end in `done!`. There is no
  read-back and no checksum on this path. For our own flash the proof is that the device
  starts our image. For a restore of raw areas it is a separate read-back and comparison
  (section 6).
- **No pre-check of the archive.** Only `meta.json` is parsed before the device is
  touched ([F: lib/src/flash.rs#L467-L475](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/flash.rs#L467-L475)).
  A damaged payload file is found when its step starts, after earlier steps have
  written. Test the zip and its hash before flashing.
- **Archives can carry any device command.** flashthing runs every `bulkcmd` and `run`
  step in a `meta.json` without asking
  ([F: lib/src/flash.rs#L85-L89](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/flash.rs#L85-L89)).
  Our archive has one, `amlmmc key`
  ([B: mainline-flashthing.bbclass#L87-L92](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L87-L92)).
  Read the `meta.json` of any archive that is not ours before using it.
- **`sparse: true` and the erase timeout.** Step 4 of our archive is sparse: the board
  layer hardcodes it
  ([B: mainline-flashthing.bbclass#L91](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L91)).
  flashthing then sends one `mmc erase` over the whole-erase-group part of the span and
  afterwards skips chunks that are all zeros
  ([F: lib/src/aml.rs#L1078-L1122](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1078-L1122)).
  Every device command has a 10 second answer limit
  ([F: lib/src/usb.rs#L5](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/usb.rs#L5),
  [F: lib/src/aml.rs#L864-L869](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L864-L869)).
  In issue #5 (web; v0.6.0, an archive made by the same class as ours) both boot writes
  went through, the erase of 2,793,472 sectors started, and 10 seconds later the run
  ended with "USB error: Operation timed out", exit status 0, and a device that no
  longer answered. The user entered USB mode again, flashed the extracted folder with
  `sparse` set to `false` on the `.wic` step, and the device cold-booted the new image;
  that full write took 195 seconds. One user, one unit, cause not established. The
  maintainer's only reply does not address it.
- **What we do about it.** Flash the extracted folder with `"sparse": false` on the
  `.wic` step (flashthing accepts a folder,
  [F: cli/src/main.rs#L132-L149](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/cli/src/main.rs#L132-L149)).
  That path sends no `mmc erase`, every chunk gets the retry, and the key area is
  overwritten only when the image's own bytes reach it. Later, a small task in our
  image recipe can emit the archive that way `(guess)`, untested.
- **Windows.** The README says: "FlashThing may require special drivers (I don't have a
  Windows machine to test on)" and points to a driver script from a third-party host
  ([F: README.md#L55-L61](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/README.md#L55-L61)).
  Running that script is an owner decision: it runs a downloaded program and may change
  the USB driver the working backup setup depends on. `superbird-tool` already works on
  the owner's PC (through our wrapper), so try check D with the driver that is there
  first `(guess)`.
- **Getting it for Windows.** The README's install line is `cargo install
  flashthing-cli`
  ([F: README.md#L22-L26](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/README.md#L22-L26)),
  which takes whatever version crates.io has that day. Prefer one of two pinned
  routes: build the `flashthing-cli` package from a checkout of tag `v0.6.0`, which is
  commit `8014613`, the commit this study read; or download
  `flashthing-cli-windows-x86_64.exe` (7,990,784 bytes) from the v0.6.0 GitHub release
  and check that its SHA-256 equals the digest GitHub lists for that file,
  `9791ab9d1493dbc1e9376dc286a17cee929a6cd99dea0ed1515b16bc6c8f8e32`. That digest is
  computed by GitHub from the uploaded file; the release has no separate checksum file
  or signature, so it proves the download is the uploaded file, not who built it.
  Neither route was tried here.
- **Long writes and Windows power saving.** The `.wic` write with `sparse` off took 195
  seconds in issue #5. A PC that sleeps, or a USB port that Windows suspends to save
  power, would cut it mid-write. Set sleep to "never" and USB selective suspend to
  "disabled" in the power plan before flashing, and restore them after `(guess: that
  selective suspend can hit an active transfer)`.

### What could make USB mode unreachable, or recovery impossible

None of these is part of our flash. "Works on our chain?" asks whether the command
would do anything once our image is on the device.

| Cause | Where | Works on our chain? | Notes |
| --- | --- | --- | --- |
| eFuse write from the vendor program | burn mode `(guess)` | yes: burn mode runs the vendor firmware stack from RAM, whatever is on the eMMC | `efuse write`, `secure_boot_set`, `password_set`, `customer_id_set`, `amlogic_set` ([UB: common/cmd_efuse.c#L34-L49](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_efuse.c#L34-L49); enabled in [UB: superbird_production.h#L490-L495](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/board/amlogic/configs/superbird_production.h#L490-L495)). Runs only if typed or carried by an archive. Whether a fuse on this chip can switch USB mode off was not found |
| eFuse write from the mainline U-Boot | `sm efusewrite` ([SBU: cmd/meson/sm.c#L122-L141, #L179](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/cmd/meson/sm.c#L122-L141)) | **no**: it asks the secure firmware, which has no such call (below) | only reachable from a U-Boot console |
| eFuse write from Linux on our image | the kernel's eFuse file | **no** (below) | answered from source; no change in our layer needed |
| Permanent eMMC write protection | vendor program: `amlmmc write_protect ... permanent` ([UB: common/cmd_aml_mmc.c#L1754-L1771, #L2186-L2200](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L1754-L1771); listed in [S: uboot-command-reference.txt#L148-L149](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/uboot-command-reference.txt#L148-L149)) | yes | a locked bad boot image could not be replaced, though RAM loading over USB would still work `(guess)` |
| Raw eMMC register write | vendor program: `amlmmc ext_csd <dev> <byte> <value>` (section 1) | yes | can change the boot partition choice (reversible) and, by the eMMC standard, one-time bits `(guess: bit meanings not read from a source here)` |
| `fastboot flashing unlock` | the vendor bootloader's fastboot | n/a | AGENTS.md rule 3. See below |
| Hardware | | | dead port, cable, buttons, eMMC wear. Not fixable by software |

**eFuses from Linux: not possible through the kernel's eFuse file.** Three layers, the
last one a wall:

1. The driver is built in and does have a write function, which sends secure-monitor
   call `0x82000031`
   ([B: superbird.cfg#L121-L126](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-kernel/linux/linux-superbird/superbird.cfg#L121-L126),
   [K: drivers/nvmem/meson-efuse.c#L29-L39, #L85-L86](https://github.com/gregkh/linux/blob/bff90486aa66dbad83a0777f3c17e34fcf26a3e5/drivers/nvmem/meson-efuse.c#L29-L39),
   [K: drivers/firmware/meson/meson_sm.c#L44-L46](https://github.com/gregkh/linux/blob/bff90486aa66dbad83a0777f3c17e34fcf26a3e5/drivers/firmware/meson/meson_sm.c#L44-L46)).
2. The device tree node is read-only. The board file's `&efuse` block only adds two
   cells
   ([B: meson-g12a-superbird.dts#L367-L379](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-kernel/linux/linux-superbird/meson-g12a-superbird.dts#L367-L379));
   the node it extends carries `read-only;`
   ([K: meson-g12-common.dtsi#L53-L60](https://github.com/gregkh/linux/blob/bff90486aa66dbad83a0777f3c17e34fcf26a3e5/arch/arm64/boot/dts/amlogic/meson-g12-common.dtsi#L53-L60)).
   The kernel turns that into a read-only flag and answers writes with an error
   ([K: drivers/nvmem/core.c#L977-L978, #L267-L268](https://github.com/gregkh/linux/blob/bff90486aa66dbad83a0777f3c17e34fcf26a3e5/drivers/nvmem/core.c#L977-L978)).
   This gate is a fence, not a wall: the kernel also has a root-writable `force_ro`
   switch that clears the flag
   ([K: drivers/nvmem/core.c#L184-L204](https://github.com/gregkh/linux/blob/bff90486aa66dbad83a0777f3c17e34fcf26a3e5/drivers/nvmem/core.c#L184-L204)).
3. The call leaves Linux and lands in the secure firmware (BL31). Ours is not the
   vendor's: the recipe signs with fip-tool's default, which is mainline TF-A v2.14 at
   `8bcd40a` plus three patches
   ([B: superbird-uboot_git.bb#L23-L26](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L23-L26),
   [FTb: tfa/README.md#L8-L14, #L48-L52](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/b1992a16cc9aa393920b701d1d39c3fedfb68d8d/tfa/README.md#L8-L14)).
   That firmware handles eFuse read (`0x82000030`) and eFuse size (`0x82000033`).
   `0x82000031` is not in its list, so it falls to "Unhandled SIP SMC" and returns an
   error
   ([TFA: plat/amlogic/common/aml_sip_svc.c#L54-L88](https://github.com/ARM-software/arm-trusted-firmware/blob/8bcd40a58d98dce5fcf63acc0482db0ff8fb08ab/plat/amlogic/common/aml_sip_svc.c#L54-L88),
   [TFA: plat/amlogic/g12a/g12a_def.h#L117-L125](https://github.com/ARM-software/arm-trusted-firmware/blob/8bcd40a58d98dce5fcf63acc0482db0ff8fb08ab/plat/amlogic/g12a/g12a_def.h#L117-L125)).
   The eFuse code behind it has a read function and nothing else
   ([TFA: plat/amlogic/common/aml_efuse.c#L14-L25](https://github.com/ARM-software/arm-trusted-firmware/blob/8bcd40a58d98dce5fcf63acc0482db0ff8fb08ab/plat/amlogic/common/aml_efuse.c#L14-L25)).

The mainline U-Boot's `sm efusewrite` makes the same call
([SBU: arch/arm/mach-meson/sm.c#L61-L80](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/arch/arm/mach-meson/sm.c#L61-L80)),
so it hits the same wall.

Limits of that answer: the prebuilt `bl31.bin` in fip-tools was not opened, so that it
matches its stated source is `(guess)`, and the three patches were not read for this
revision (the addendum study reports that none adds a write). The fuse hardware itself
is driven by a closed Amlogic blob (the SCP) that our boot image carries unchanged
([FTb: fip-tool/assets/README.md#L9, #L18-L22](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/b1992a16cc9aa393920b701d1d39c3fedfb68d8d/fip-tool/assets/README.md#L9));
whether it would burn a fuse if asked directly is not answerable from source. Reaching
it from Linux would mean writing raw physical memory as root, which our kernel allows
because `CONFIG_STRICT_DEVMEM` is off
([B: superbird.cfg#L68-L74](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-kernel/linux/linux-superbird/superbird.cfg#L68-L74)).
Nothing in the board layer does that. It is a deliberate-attack path, not an accident
path. `sidething-dev-image` has a root login with no password over USB, so there anyone with
the cable is root; `sidething-image` has no logins at all. Turning that option on later is
reasonable hardening, not a requirement for the flash.

**Does anything do something permanent without being asked?** We found nothing that
does. flashthing's two step types send only `mmc dev`, `amlmmc key`, `mmc write`,
`mmc erase` and `mmc dev 1 0`
([F: lib/src/aml.rs#L1039-L1051, #L1075-L1089](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1039-L1051)).
Our archive adds one `amlmmc key`. No eFuse write was found in the vendor burn commands
those steps send, in the mainline board code or in the board layer's scripts. The
mainline side writes its environment file on the `env` partition (the try counters,
every boot,
[SBU: spotify-carthing.c#L963-L970](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L963-L970))
and reboot-reason registers that lose their value with power
([FT: tfa/README.md#L20-L22](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/tfa/README.md#L20-L22)).
"Found nothing" is the limit of a source search: the vendor program on the device and
the closed blobs were not read.

### If a screen appears instead of USB mode

This matters every time buttons 1 and 4 are held on a device whose boot partitions carry our
image. USB mode has a black screen. **If a help screen or a boot menu appears, press nothing:
not the knob, not any button. Unplug, change the cable or the port, and try again.**

Why: if the ROM wanted USB mode but got no answer (a charge-only cable, a bad port), it starts
from the eMMC, and our bootloader then opens its boot menu by itself
([SBU: spotify-carthing.c#L382-L394, #L806-L811](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L382-L394)). First comes
"MASK-ROM USB RECOVERY FAILED" with "Press to dismiss"; the knob, "back" or buttons 1 or 4
dismiss it. Behind it is the menu, with its first entry already selected
([SBU: cmd_bootmenu.c#L1383, #L1419-L1429](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/cmd_bootmenu.c#L1419-L1429)):

- **"Fastboot"**, the first entry: one press of the knob runs `fastboot 0`, which AGENTS.md
  rule 3 rules out;
- **"Target Disk Mode"**, the second: it gives the PC the whole user area as a writable USB disk
  ([SBU: cmd_bootmenu.c#L98-L104](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/cmd_bootmenu.c#L98-L104)).

So two presses of the knob on that help screen are enough to start fastboot. Holding the menu
button at power-on opens the same menu
([SBU: spotify-carthing.c#L824-L829](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L824-L829)). **If a new disk ever
appears in Windows, never let Windows initialise or format it**: decline, and unplug the device.

**What `fastboot flashing unlock` does.** The rule comes from the people who first got
root on the Car Thing: "this bricked every device we tried it on. You will end up with a
blank, black screen on boot, and we have yet to discern how to recover from this"
([BC: README.md#L158-L159](https://github.com/frederic/superbird-bulkcmd/blob/4b0a49abcbc71fae9fc1b2e47be8aa1b4dcacb2e/README.md#L158-L159)).
That is an old report with no cause attached. In the published vendor source `(guess:
that the device runs it)`, unlock on a locked device prints "Erasing userdata
partition!", erases the `data` partition, and sets a `lock` variable in RAM; the line
that would save it is commented out
([UB: drivers/usb/gadget/f_fastboot.c#L1036-L1059, #L1085-L1089](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/usb/gadget/f_fastboot.c#L1036-L1059);
factory default `lock=10001000`,
[UB: superbird_production.h#L126](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/board/amlogic/configs/superbird_production.h#L126)).
By that source it changes nothing permanent, and a black screen afterwards would fit a
stock system that cannot start with an empty `data` partition `(guess)`. But the source
does not show a brick, the people who saw one could not explain it, and we cannot
confirm the device runs exactly this source. So the reason to attach to the rule is: it
erases user data at once, its real effect on these devices was never explained, and
nothing we want needs it. The rule stays as written.

## 5. Trying the build without writing storage

What exists upstream:

```
fip-tool ramboot <path>/u-boot.bin.spotify.encrypt            # pure Go
python superbird_tool.py --burn_mode <path>/u-boot.bin.spotify.encrypt
```

Both start from USB mode (buttons 1+4). The ROM loads the stock first stage, which
checks and loads our signed bundle into RAM
([FT: fip-tool/README.md#L21-L22, #L43-L44](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/fip-tool/README.md#L21-L22),
[S: Readme.md#L139-L144](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L139-L144)).
Our build already deploys that file next to the image
([B: superbird-uboot_git.bb#L33-L34](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L33-L34)).
`ramboot` is marked hardware-verified upstream.

What happens next: the mainline U-Boot notices it was loaded over USB and goes straight
into its fastboot screen, with "FASTBOOT" on the panel and USB ID `18d1:fada`
([SBU: spotify-carthing.c#L759-L763, #L800-L804](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L800-L804),
[SBU: README.md#L56-L58](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/README.md#L56-L58)).
**The test ends there: look at the screen, unplug.** At that point the device is a
fastboot listener, and AGENTS.md rule 3 bans every fastboot command. **So this test is not
simply optional: it needs the owner's decision under rule 3 first** (checklist step 9), and
without a yes it is skipped. If the owner says yes:

- Send it nothing. Before plugging in, close every program that might talk to it by
  itself: Terbium or any other web flasher tab, Android tools, any `flashthing-cli` run
  with `--fastboot` or `--console`.
- That an idle fastboot listener does nothing until it is sent a command is `(guess)`:
  we did not read the mainline fastboot loop for anything it does unprompted.
- There is no burn-mode alternative for going further, because this U-Boot does not
  speak the Amlogic burn protocol.

What it proves: the stock first stage on this unit accepts our signature; our TF-A and
U-Boot start on this unit's memory and panel; USB works from U-Boot.

What it does not prove: that the 2 MiB boot image is laid out right for a cold start from
`boot0`/`boot1`; anything about our kernel, root filesystem or partition layout; that
the flash itself completes.

Does the RAM-loaded U-Boot write to storage? Its environment lives in a file on a GPT
partition named `env`
([SBU: configs/spotify_carthing_defconfig#L11-L14](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/configs/spotify_carthing_defconfig#L11-L14)).
The Debian-state device has no such partition, so a save should fail without writing
`(guess)`. The code comments mention saves that can fire at start, such as a brightness
default ([SBU: spotify-carthing.c#L312-L319](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L312-L319)).
To be sure, take a partition dump before and after the test and compare hashes.

On Windows, `--burn_mode <file>` is not in `windows_fix.py`'s allowed list, and it is a
RAM load, not a read. So no tool for this test exists on Windows yet: it needs either a
Linux host, or a change to the wrapper that adds only this command, written so that it
cannot reach a write, reviewed in a PR, and run by a person.

A possible second test, not documented upstream: from the vendor burn-mode program, load
our kernel, device tree and a RAM disk into memory and start them with `booti`, the way
`superbird-tool` starts its own adb kernel
([S: superbird_device.py#L380-L387](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L380-L387)).
That would run our kernel under the vendor firmware stages, not ours, so it proves less
than it seems. `(guess)`, untested, and not recommended before the simpler checks.

## 6. The round trip

Statuses: **tested** means upstream reports a hardware test of that exact route;
**documented** means upstream describes it but reports no test of this exact
combination; **inferred** means we put it together from documented parts.

Every `flashthing-cli` line below means: full path to a folder or zip whose hash was
checked, no flags. A run that does not end in `done!` failed. A run that does is still not
proof (section 4): every restore of raw areas needs the read-back described below.

| Leg | Route | Tool | Files and where they come from | Status |
| --- | --- | --- | --- | --- |
| (a) Debian now → Yocto | USB mode, then `flashthing-cli <full path to the extracted folder>` with `sparse` off on the `.wic` step | flashthing-cli | the folder, from our build's zip | tested upstream as the normal install of yocto-superbird and Nocturne images from a stock-layout device ([B: README.md#L62-L71](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/README.md#L62-L71)); with `sparse` off, reported once by a user (issue #5, web). Starting from the Debian kiosk state, and from Windows: inferred |
| **(e1) Yocto → owner's raw areas** (main way back, part 1) | USB mode, then `flashthing-cli <full path to the restore folder>`, then the read-back below | flashthing-cli | the restore folder below: the owner's `user-start.raw`, `reserved.raw`, `env.dump`, `boot0.raw`, `boot1.raw` | inferred, untested. Same step types and the same device commands as our own flash |
| **(e2) → owner's backup** (main way back, part 2) | unplug, USB mode again, then `docs/setup-device.md` step 6: the small read, then `superbird-tool --restore_device` with the copy of the backup that leaves out `bootloader.dump` | superbird-tool | the owner's hash-matched backup: stock 8.9.2 plus whatever had been changed on it, not proven clean factory | proven on this device in the stock layout: on 2026-12-20 a full restore was read back identical on all 17 files (`docs/setup-device.md` does not say so yet). That does not show it restores all of `env` (below). After (e1): inferred, because (e1) puts back the stock table the restore needs. **Only after the read-back shows the owner's table** |
| (c) owner's backup → Debian kiosk, **a fresh install** | `docs/setup-device.md` step 7 | superbird-tool | the kiosk release folder | done by this project. It does not bring back the kiosk as it is now: apps, services, settings and SSH keys added since the install are gone unless they were saved off the device before the flash |
| (b) Yocto → clean factory 8.2.5 (optional) | USB mode, then `flashthing-cli <full path to the archive copy>` with both `sparse` flags off | flashthing-cli | Terbium's factory reset archive, from the address and SHA-256 in its manifest (section 2) | inferred. Its first stage differs from this unit's eMMC copy, but this unit runs it over USB (check O). The same archive is tested over fastboot (PR #4). Over burn mode: inferred |
| (b2) the same with this unit's own first stage | as (b), with `stock-boot-partition.bin` in the copy replaced by an image built from the owner's `bootloader.dump`, or with the last three steps removed and `flash_boot_partition.py stock --stock-bootloader <owner's dump>` run afterwards | flashthing-cli, fip-tools | the archive; the owner's `bootloader.dump` | inferred. Nobody reports this combination |
| (b1) if (b) or (b2) fails partway | (e1), then (e2) | flashthing-cli, superbird-tool | as (e1) and (e2) | inferred |
| (c') after (b) or (b2): factory 8.2.5 → the device as it was | (e1), its read-back, then (e2) | flashthing-cli, superbird-tool | the restore folder and the owner's backup | inferred. **(e2) alone is not enough:** it does not write `reserved` or the boot partitions, so the archive's generic key area, table and boot images would stay. Skip (e1) only if the owner does not want those back |
| exact boot partitions back, alone | (e1)'s folder with only its two `writeBootPartition` steps. Or `flash_boot_partition.py raw`, under the limits in the notes below | flashthing-cli, or fip-tools | `boot0.raw`, `boot1.raw` from section 1 | inferred |
| (d) anything → Yocto again | same as (a) | flashthing-cli | the folder | same as (a). Upstream's own recipes re-flash this way: `just flash` and its install script run `flashthing-cli` on the zip with no flags, which is burn mode ([B: Justfile#L189-L191](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/Justfile#L189-L191), [B: scripts/superbird-install#L42-L47](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/scripts/superbird-install#L42-L47)): documented. Their faster single-partition path uses fastboot ([B: Justfile#L248-L254](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/Justfile#L248-L254)), which rule 3 rules out for us |

### The restore folder for (e1) `(guess)`, untested

A folder on the PC holding the five files and this `meta.json`. Nothing else goes in it.

```json
{
  "metadataVersion": 2,
  "name": "restore-owner-raw-areas",
  "version": "1",
  "description": "Put back the start of the user area, reserved, env, boot0 and boot1 from the owner's copies",
  "steps": [
    { "type": "writeUserArea", "value": { "lba": 0, "data": { "filePath": "user-start.raw" } } },
    { "type": "writeUserArea", "value": { "lba": 73728, "data": { "filePath": "reserved.raw" } } },
    { "type": "writeUserArea", "value": { "lba": 237568, "data": { "filePath": "env.dump" } } },
    { "type": "writeBootPartition", "value": { "hwpart": 1, "data": { "filePath": "boot0.raw" } } },
    { "type": "writeBootPartition", "value": { "hwpart": 2, "data": { "filePath": "boot1.raw" } } }
  ]
}
```

| Step | File | Target | Sectors | Bytes |
| --- | --- | --- | --- | --- |
| 1 | `user-start.raw` | user area | 0 to 73727 | 37,748,736 |
| 2 | `reserved.raw` | user area | 73728 to 204799 | 67,108,864 |
| 3 | `env.dump` | user area | 237568 to 253951 | 8,388,608 |
| 4 | `boot0.raw` | `boot0` | 0 to 4095, or 0 to 8191 on a 4 MiB part | 2,097,152 or 4,194,304 |
| 5 | `boot1.raw` | `boot1` | the same | the same |

`env.dump` is the one from the backup; the other four are the ones in `raw-method-b`, once
method A has agreed with them (section 1). Copy them into the folder; do not move them. All
five are plain copies from the first sector of the range they go back to, so nothing is shifted.

**Why `env.dump` is written raw.** (e2) does not put back the whole `env` partition.
`superbird-tool` sends `env.txt` and runs `env save`
([S: superbird_tool.py#L372-L380](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L372-L380)), and the vendor program then
writes 64 KiB at the start of the partition
([UB: superbird_production.h#L227](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/board/amlogic/configs/superbird_production.h#L227),
[UB: common/env_mmc.c#L188-L199](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/env_mmc.c#L188-L199)). `env` is 8 MiB, from sector
237568 ([F: lib/src/partitions.rs#L37-L41](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L37-L41)). After our image
has overwritten it, the other 8,323,072 bytes would keep our bytes. The restore proven on
2026-12-20 could not show this: nothing had overwritten those bytes `(guess)`. (e2) then writes the first
64 KiB again, which that restore did show comes out identical to the backup. Raw is the only
complete way here: the tool's own full restore never sends `env.dump`.

**`bootloader.dump` is not in this folder, on purpose.** By the vendor source it
is a copy of `boot1` on a part with 4 MiB boot partitions and of the user area on one with
2 MiB (section 1), and it lacks sector 0 either way.
`user-start.raw` holds the user area's real bytes, sector 0 included. If `bootloader.dump`
is ever written to the user area by hand, it goes to sector 1, never 0: it has no info
sector in front
([UB: common/store_interface.c#L1588-L1589](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/store_interface.c#L1588-L1589),
[UB: common/cmd_aml_mmc.c#L487-L507](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L487-L507)). Terbium's build
script refuses to write a bare `bootloader.dump` for the same reason
([T: scripts/build-stock-archive.mjs#L165-L169](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/scripts/build-stock-archive.mjs#L165-L169)).

**The gap files are not in this folder either.** After (e1) and (e2) the gaps keep our
image's bytes, believed harmless `(guess)`. If the owner wants them back too, put each
`gap-*.raw`, `gap-tail.raw` included if there is one, in a second folder of the same
form, one `writeUserArea` step per file with `lba` set to its first sector (decimal) from the table in section 1. Only with those is every
overwritten byte put back.

Why the rest should work, from flashthing's source:

- Both step types are handled by the burn-mode runner, which needs only these fields:
  `lba`, `data` and an optional `sparse` for a user-area write; `hwpart` (1 for `boot0`,
  2 for `boot1`) and `data` for a boot-partition write
  ([F: lib/src/flash.rs#L99-L102](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/flash.rs#L99-L102),
  [F: lib/src/config.rs#L322-L338](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/config.rs#L322-L338)).
  Leaving `sparse` out means no erase and a plain write of every chunk. File names are looked
  up inside the folder given on the command line
  ([F: lib/src/native.rs#L273-L278, #L302-L307](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/native.rs#L273-L278)).
- flashthing sends `amlmmc key` itself before each of these writes, so the key-area
  guard is off for them without a `bulkcmd` step
  ([F: lib/src/aml.rs#L1036-L1051](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1036-L1051),
  [F: lib/src/aml.rs#L1075-L1076](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1075-L1076)).
  Its refusal of `reserved` applies only to name-based partition access, not to a write
  by sector
  ([F: lib/src/aml.rs#L906-L909](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L906-L909)).
- A boot-partition payload may be up to 8 MiB, so a 4 MiB `boot0.raw` fits
  ([F: lib/src/aml.rs#L1029-L1035](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1029-L1035),
  [F: lib/src/lib.rs#L248](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/lib.rs#L248)).
- These are the same device commands our own flash sends, so (e1) adds no new kind of
  write, only the owner's bytes in place of ours.
- The first stage the ROM runs should not change on this route: our boot file carries the
  first stage of the owner's `bootloader.dump` (check B), to be confirmed against `boot1.raw`
  before the flash (section 1), and `boot1.raw` is the owner's own.

Before running it: each file's size is what the table above says, and
each hash matches the one recorded when the copy was taken. Read the `meta.json` once
more against the block above. A cut before the `boot1` write leaves
`boot1` startable. A cut during it may leave no valid first stage there: the ROM then goes
to USB mode by itself or needs buttons 1+4. Recovery is buttons 1+4 and (e1) again, or our
archive `(guess)`. **Do not expect a finished (e1) to boot:** `fip_a` and `fip_b` still hold
our image's bytes until (e2) writes them, and what the first stage does with those is
untested. A black screen between (e1) and (e2) is to be expected `(guess)`. Do the read-back
first, then (e2).

### Read back after (e1)

`done!` does not prove the bytes landed (section 4). Before (e2):

1. Unplug the device for ten seconds and enter USB mode again (buttons 1+4; if a screen
   appears, press nothing and see the notes below). The read-back
   has to be a burn-mode read, because the device may not start between (e1) and (e2).
2. Read `user-start.raw`, `reserved.raw`, `env`, `boot0.raw` and `boot1.raw` with the method A
   script into a third new folder, never into `raw-method-a` or `raw-method-b`. By then that
   script is a proven reader: it agreed with method B before the flash.
3. **The partition table first.** The first 16 KiB of the `reserved.raw` just read must be
   byte-identical to the owner's copy
   (`cmp -n 16384 <restore folder>/reserved.raw <read-back folder>/reserved.raw`); that covers
   every entry's name, start and size. **If it differs, stop: do not run (e2).** The vendor
   program may have regenerated the table at start-up from its device tree (section 1). (e2)
   writes by name, and each write goes to wherever the table in force puts that name: the
   vendor code adds the table's offset without comparing it with anything
   ([UB: common/cmd_aml_mmc.c#L269-L292](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L269-L292)). It does refuse
   a file larger than the partition
   ([UB: optimus_download.c#L681-L696](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/usb/gadget/v2_burning/v2_common/optimus_download.c#L681-L696)),
   but that check uses the same table. Running (e1) again may give the same result; ask first.
4. Compare the rest with the files in the restore folder. All must be identical, with two
   explained differences to write down: the three test patterns inside `reserved` (section 1),
   and the first 64 KiB of `env`, which the vendor program can save by itself at start-up and
   which (e2) writes again. A difference in `env` after byte 65,536 is not explained.
5. Any other difference, or any difference in the key area: run (e1) again and read back
   again. Do not go on to (e2) until they match.

After (e2), check the named partitions with the reader already proven here: `windows_fix.py
--dump_device` into a new folder (it deletes a folder that exists), then compare hashes with
the backup, as in `docs/setup-device.md` step 3. That covers all 8 MiB
of `env` too. The raw areas can be read with method A at that point too. Method B is possible again only once the Debian kiosk is back, after leg (c),
because it needs SSH on the device.

The same rule holds for every other leg that writes raw areas: (b), (b1), (b2), (c') and the
boot partitions alone. For (b) and (b2) compare with the archive's own files, allowing for
later steps that overwrite parts of earlier ones.
A read-back is safe only while the device has the stock layout. After our own flash, burn
mode may damage the install (section 1), so there the proof is that our image starts, and
that proves only the parts it used.

Notes:

- Legs (e1), (b), (b2) and (b1) write `boot0`, `boot1`, the user-area bootloader and
  `reserved`. Under AGENTS.md rule 2 each needs the owner's approval like any other such
  flash. (e1) is covered by the very copies it writes; the others by the same copies.
  Only flashthing, superbird-tool and fip-tools appear in these legs, as rule 2 asks.
- The way back depends on the copies, not on any third party: if the raw copies of
  section 1 were never taken, (e1) is not possible and the only road to a stock table is
  Terbium's archive.
- Leg (b) leaves the device at stock 8.2.5 with empty settings, and overwrites `reserved`
  and both boot partitions with the archive's generic bytes. The owner's backup is a
  different firmware state, which is why (c') is a separate leg, and why it starts with (e1).
- `flash_boot_partition.py raw` writes **one** image, by default to both boot partitions
  ([FT: python/flash_boot_partition.py#L158-L203, #L248-L257](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L158-L203)).
  Burn mode must already be running (section 2). Run it that way only if `boot0.raw` and
  `boot1.raw` are identical. If they differ, use the
  two flashthing steps, which take one file each. (The script also has `--boot0-only` and
  `--boot1-only`, one run per file; nothing we read reports a test of them.)
  It accepts only an image of exactly 2,097,152 bytes
  ([#L149-L155](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L149-L155)). A 2 MiB `boot1.raw` fits as
  it is. A 4 MiB one is refused: cut it to its first 2 MiB (`head -c 2097152`), and the
  script then leaves the upper 2 MiB of the partition alone. Our flash does not write that
  half either, so it should still hold the old bytes `(guess)`; the flashthing steps write
  all 4 MiB.
- Every leg starts from USB mode, so every leg depends on the same thing: buttons 1+4
  and a USB port that holds the connection. Confirm USB mode right before each flash. If a
  help screen or boot menu appears instead, press nothing; unplug and change the cable or
  port (section 4, "If a screen appears instead of USB mode").
- After leg (a), burn mode is no longer a place for harmless checks (section 1). Enter
  it only to flash.

## 7. What is still unknown, and the smallest checks

Linux reads and PC-only checks first.

| # | Unknown | Smallest check | Touches the device? |
| --- | --- | --- | --- |
| A | Is the owner's `bootloader.dump` the common stock image? | done in part (see the end). Still to do: compare it with the first 2 MiB of fip-tools' `stock.bootloader.bin`. Either way, use only the owner's copies on this unit | no |
| B | Is our `superbird-boot.bin` well formed? | done against `bootloader.dump` (see the end): size, first stage, partition list. Still to do: compare its first stage with the copy of the boot partition the ROM uses (section 1, verification step 5). Repeat after every rebuild | no (uses F) |
| M | Why does Terbium's stock first stage differ from this unit's, and would this unit start it from the eMMC? Matters only for the optional factory route | acceptance over USB is settled by O. Why they differ: most likely the firmware version (P); a byte comparison after check C would confirm it. Starting from the eMMC has no PC-only answer | no |
| O | Is the first stage `superbird-tool` sends over USB Terbium's, the owner's, or neither? | done: Terbium's, byte for byte (see the end) | no |
| P | Which stock firmware version is the owner's backup? | done: 8.9.2 in both slots, newer than Terbium's 8.2.5 (see the end) | no |
| R | Is the restore folder for (e1) right? | compare it with section 6 line by line: five steps, the owner's five files, sectors, sizes and hashes as recorded. A second person reads it | no |
| C | Is the factory reset archive what the manifest says? (optional) | SHA-256 of the download against `e7496a7f...ec99`; test the zip; read `meta.json` against the step list in section 2; size of `zero-data.bin` against the device | no |
| E | Boot partition size, user-area size, eMMC part, and which boot partition the ROM uses | the Linux files in section 1. The boot selection comes from the kernel's debug file, if the kiosk's kernel has it; burn mode cannot return it over USB. If it cannot be read, both boot partitions must hold the same first stage (section 1) | Linux reads |
| F | Raw copies of the user-area start, `reserved`, `boot0`, `boot1` and the gaps | section 1: method B first, from Git Bash or WSL; method A second, in its own folder, once its read-only script and the `windows_fix.py` list change have passed review. No agreement on the key area: stop | Linux reads; then a burn-mode session that sends no write command |
| Q | What is `bootloader.dump` a copy of? | verification step 5 in section 1: compare it with `boot1.raw` and `user-start.raw` | no (uses F) |
| G | What is in the key area? | look at bytes 16 KiB to 272 KiB of `reserved.raw`: all zeros or all `0xFF` would fit an area that was never used, but **does not prove it**: an earlier erase, or a read that hides the area, looks the same. Treat the copy as if it held keys either way | no (uses F) |
| H | Does the vendor kernel guard the key area or hide the boot devices? | falls out of method B in section 1 | Linux reads |
| D | Does `flashthing-cli` work from the flashing PC, with the USB driver already installed? | USB mode, then `flashthing-cli --bulkcmd "echo check-d"` and nothing else on the line. The vendor program hands any command it does not handle itself to its command line and answers "success" when it returns 0 ([UB: optimus_transform.c#L518-L534](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/usb/gadget/v2_burning/v2_usb_tool/optimus_transform.c#L518-L534)); `echo` is built in ([UB: superbird_production.h#L502](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/board/amlogic/configs/superbird_production.h#L502)) and touches no storage `(guess: that the device runs this source)`. Expect `success` and exit status 0; anything else is a failure (section 4, exit status). Loading the RAM program is still not strictly read-only (section 1), as in every `superbird-tool` session so far. Earlier drafts used `amlmmc part 1`: it prints the partition table but first calls the eMMC start-up code ([UB: common/cmd_aml_mmc.c#L1561-L1585](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L1561-L1585)), which can rewrite `reserved` if it has not run yet in that session ([UB: drivers/mmc/mmc.c#L1855-L1894](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L1855-L1894)). `echo` proves the link without that | burn mode, no storage command |
| I | Does our signed bootloader start on this unit? | section 5, **only if the owner decides for it under rule 3**: stop at the FASTBOOT screen and send nothing; hash a partition dump before and after | RAM only |
| N | Does this device's eMMC finish a 1.3 GiB erase inside 10 seconds? | do not find out: flash with `sparse` off | no |
| J | Does the burn-mode program see a partition table on a mainline-layout device, and does it write one? | only answerable after a flash, and the looking may itself damage the Yocto install (section 1). Do it only when ready to flash again: `flashthing-cli --bulkcmd "amlmmc part 1"` in USB mode, which runs the eMMC start-up code (check D) | burn mode, later |
| K | Does the factory reset archive work over burn mode? | ask upstream (flashthing or Nocturne) whether anyone ran it without fastboot. Otherwise only leg (b2) itself answers it | no |

Closed by source reading (section 4):

- Former unknown L, eFuse writes from Linux on our image: not possible through the
  kernel's eFuse file, and the mainline U-Boot command hits the same wall.
- Boot partition size against our image: a 2 MiB image fits both sizes.
- Default transport of `flashthing-cli`: burn mode.
- What Terbium's pinned first-stage hash is computed over: the first 64 KiB of its own
  8.2.5 dump (section 2). That closed the "how", and opened unknown M.

## Not verified

- Nothing here was run on a device or built, except where the text says so: the PC-only
  checks at the end, and the legs marked as done or proven in section 6.
- What `bootloader.dump` contains (section 1). Read from the vendor source; the raw copies
  will settle it.
- The capture block, the comparison blocks and the debug-file read in section 1. Not run
  against a device.
- **That this unit starts the factory archive's first stage from the eMMC.** It does over
  USB (check O); the rest is unknown M. Leg (b) stays the second choice. The owner's way back, (e1) then (e2), does not depend on it.
- The vendor program in the device's RAM matching `spsgsb/uboot` at the cited commit.
  Everything marked `UB:` depends on it. `(guess)`
- Whether the vendor program writes to the eMMC by itself when loaded, on the device as
  it is and on a device with our layout, and where such a write would land. Read from
  source only.
- Methods A and B in section 1. No upstream tool saves these areas; the command
  sequences are ours. The Linux files and devices method B reads were not checked on
  the kiosk's vendor kernel.
- That `amlmmc key` is needed for raw reads on this device, and that its flag survives
  until the reads (the order of commands matters).
- The contents of `unbrick.bin`, `mpt.bin` and the 8.2.5 archive. Not downloaded. That
  the recovery image covers the key area is arithmetic from its size. Payload sizes
  other than the two the build script fixes are unknown. That the published archive was
  built by the script in the repository is assumed.
- That the factory reset archive runs over burn mode. Upstream's test table is for
  fastboot. The cut-by-cut table for it in section 2 is inferred throughout.
- That USB mode is reached by itself with both boot partitions wiped or holding a
  refused first stage. Stated upstream; the fip-tools docs record no test. With the
  buttons held it does not depend on eMMC content.
- That the device starts Debian again after a cut in steps 2 or 3. It follows from the
  first stage's search order, which upstream observed on stock FIPs; whether the kiosk
  image left `fip_a` and the partition table as the first stage expects was not checked.
- That the first stage tries `boot1` after a bad `boot0` bundle: upstream calls it
  "implied, not directly tested".
- Whether any eFuse on this chip can disable USB mode, and what `fastboot flashing
  unlock` really did to the devices in the original report.
- That the prebuilt BL31 in fip-tools matches its stated source, and what its three
  patches contain. The no-eFuse-write conclusion rests on it. Whether the SCP blob has
  an eFuse write reachable from the non-secure side.
- The resolved `.config` of our U-Boot and kernel builds. Read from recipes, fragments
  and defaults only.
- That an eMMC reset or power cycle returns the access bits to the user area. The vendor
  source says so in a comment; the eMMC standard was not opened.
- Which boot partition this unit's ROM uses. Upstream read `boot1` on shipped devices.
- What an idle mainline fastboot listener does by itself (section 5).
- The key area's purpose. No source says what stock firmware stores there.
- `flashthing-cli` on Windows, and whether it works with the USB driver already
  installed. Its author has no Windows machine
  ([F: README.md#L55-L61](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/README.md#L55-L61));
  the driver script that README suggests was not read.
- Whether this device's eMMC completes a large erase inside flashthing's 10 seconds.
  Issue #5 is one report.
- That the USB transfers of a flashthing run are ever short in practice. The source shows it
  would not notice (section 4).
- The restore folder for leg (e1) and the whole owner's way back, (e1) then (e2). Built
  from flashthing's source and our own flash's steps; never run.
- That the gaps between stock partitions hold nothing anyone needs (section 1).
- The `flashthing-cli` Windows build or release file, and the effect of USB selective
  suspend on a long write.
- The thingify.tools stock dumps and the iFixit guide: seen in search results only.
- The device's history before the owner's dumps. If an earlier flash already ran a
  recovery image, the key area on the device is already generic.

## Checks already run (2026-12-21, on the PC only)

- **A, on the owner's backup.** The two dumps' `bootloader.dump` files have the same hash
  as each other and are 2,097,152 bytes. That hash is not the value pinned upstream, and
  it could not be: upstream's file is 4 MiB. So the whole-file comparison says nothing, and
  the owner's copy stays the one to build boot images from, once matched against `boot1.raw`.
  The comparison against the first
  2 MiB of upstream's file has not been run. Two equal dumps do not show which partition they
  were read from (section 1).
- **B, on our build.** `superbird-boot.bin` is 2,097,152 bytes. Its 64 KiB from byte 512
  are identical to the first 64 KiB of the owner's `bootloader.dump`: our boot file
  carries the first stage of that dump. Whether it is the one this device's ROM starts is to
  be confirmed against `boot1.raw` (section 1). **Neither hashes to the value
  Terbium pins (`d6aad144...3049`). This is a failed check, not a footnote:** Terbium's
  script computes that value over the same byte range of its own 8.2.5 dump (section 2),
  so its stock first stage is not the one on this unit's eMMC. Check O explains why that
  is less worrying than it looks. The `.wic` partition table lists `env`,
  `boot_a`, `root_a`, `boot_b`, `root_b` and `bandaid` at the expected blocks.
- **O, on the owner's `superbird-tool` folder.** `images/superbird.bl2.encrypted.bin` is
  65,536 bytes, SHA-256 `d6aad144...3049`: exactly the value Terbium pins. It is the file
  the tool sends first to start burn mode, so this unit's ROM has accepted Terbium's first
  stage, and that first stage has started this unit's memory and loaded the vendor
  program, in every backup and restore session. It is not the owner's: 65,267 of the
  65,536 bytes differ from the first 64 KiB of the owner's `bootloader.dump`. So this unit
  runs at least two different first stages, if `boot1.raw` confirms that the dump's is the one
  the ROM starts (section 1).
- **P, on the owner's backup.** `/etc/superbird/version` inside `system_a` and `system_b`
  says `v8.9.2-release` in both. Terbium's archive is 8.2.5, an older release, so a first
  stage that changed between the two is the likeliest cause of the difference `(guess)`.
  So the main way back returns to stock 8.9.2 plus whatever had been changed on the device
  before the backup. The version file does not prove the rest is unmodified factory content.
- **Our archive's step list.** The `meta.json` inside our last built flashthing zip,
  read on the PC: four steps, `bulkcmd` `amlmmc key`, `writeBootPartition` hwpart 1 and
  hwpart 2 with `superbird-boot.bin`, and `writeUserArea` lba 0 with `superbird.wic` and
  `sparse` on. No `bandaid.ext4` step.
- Every GitHub link in this file was fetched at its commit and each line range exists.
