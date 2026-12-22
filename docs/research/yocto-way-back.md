# The way back from our Yocto image (research)

Question: if we flash our Yocto image (built on `meta-superbird`) onto the Car Thing, can
the device always be brought back: to factory firmware, to the owner's backup, to the
Debian kiosk, and to our image again? What has to be saved first, and what can go wrong
at each step of the flash?

Answered from source files, upstream docs and one upstream pull request. Nothing was
downloaded as a binary, built, run or flashed, and no device was touched. This builds on
[nocturne-flash.md](nocturne-flash.md) and does not repeat it.

## For the owner

**Verdict: recoverable on paper from every failure we could name. Not yet proven on this
device.**

- Nothing in the four flash steps, and nothing the new bootloader does by itself, writes
  outside the eMMC. USB recovery mode (hold buttons 1 and 4 while plugging in) lives in
  the chip's read-only ROM and is checked before anything on the eMMC is read. Upstream
  tested it with the whole user area zeroed and with `boot0` and `boot1` wiped.
- A power cut or USB drop in any step leaves a device that either still starts the old
  system, or shows a black screen or restarts in a loop. In all of those states the
  documented fix is the same: buttons 1 and 4, then run the flash again or run the stock
  restore.
- There is a ready-made road back to factory firmware that does not need the partition
  table: Terbium's "Factory Reset to Spotify" archive (stock 8.2.5). It is a
  `flashthing` archive made only of raw writes, the same kind of steps our own image
  uses. After it, the device has its stock partition table again, so the backup restore
  the owner already proved works as before.
- The serial number and Bluetooth address are in the chip's eFuses, not on the eMMC. The
  flash cannot change them.

What keeps this from a plain "yes":

1. The one area of unknown content is the 256 KiB key area inside `reserved`. Our flash
   erases it. Everyone who used the factory reset archive has also overwritten it, and
   upstream reports stock firmware working afterwards, but nobody documents what was in
   it. A raw copy taken first makes this harmless.
2. The stock restore was hardware-tested by its author over the fastboot transport,
   which AGENTS.md rule 3 bans. The burn-mode transport uses the same archive and the
   same kind of writes as a Nocturne install, but upstream does not say it tested that
   exact combination.
3. `flashthing-cli` is untested on Windows by its author, and this project has only run
   `superbird-tool` there.
4. Three things could in theory block recovery for good, and none is part of the flash:
   an eFuse write, a permanent eMMC write-protect command, and `fastboot flashing unlock`.
   They only happen if someone types them. Section 4 lists them.

**Before the first Yocto flash, in this order:**

1. Compare the SHA-256 of the backup's `bootloader.dump` with the stock value pinned
   upstream (section 7, check A). No device needed.
2. Check our build output on the PC: `superbird-boot.bin` is exactly 2,097,152 bytes and
   carries the stock first stage (check B). No device needed.
3. Save raw copies of `reserved`, `boot0` and `boot1`, by two different read-only
   methods, and compare them (section 1). Keep them with the backup, off the PC too.
4. Get the factory reset archive and check its SHA-256 against the value in Terbium's
   manifest (section 2). Keep it with the backup. Owner decision: it is 298 MB of
   Spotify firmware from a third-party host.
5. Prove `flashthing-cli` can talk to the device from the PC that will flash, with one
   read-only command (check D).
6. Optional: load our signed bootloader into RAM only and look at the screen (section 5).
7. Write the four round-trip legs into `docs/setup-device.md` with the exact files
   (section 6), and have the owner approve the flash under AGENTS.md rule 2.
8. Only then flash, on the USB port and powered hub that worked for the backups.

## Sources

Prefixes from [nocturne-flash.md](nocturne-flash.md) keep their commits: `N:`
(`usenocturne/nocturne` `fda77b6`), `B:` (`JoeyEamigh/yocto-superbird` `bcba744`), `F:`
(`JoeyEamigh/flashthing` `8014613`), `T:` (`addidotlol/terbium` `419da73`), `S:`
(`ThingLabsOSS/superbird-tool` `da05fb4`), `UB:` (`spsgsb/uboot` `fd61b37`), `FT:`
(`ThingLabsOSS/superbird-fip-tools` `a1696cf`). One more:

| Repo | Commit | Why |
| --- | --- | --- |
| `ThingLabsOSS/superbird-uboot` | `89aaad01944b8f9c3962b6a5695b453e5d5e1bb7` | the mainline U-Boot our build compiles, pinned in [B: superbird-uboot_git.bb#L9-L10](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L9-L10). `SBU:` |

Two limits on these sources:

- Everything from `UB:` describes Spotify's published vendor U-Boot. That the program
  running on the device in burn mode matches it is an inference, so those claims are
  `(guess)`.
- Our build compiles `fip-tool` from `superbird-fip-tools` at `b1992a1`
  ([B: superbird-fip-tools-native_git.bb#L7](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-fip-tools/superbird-fip-tools-native_git.bb#L7)).
  The docs read here are at `a1696cf`, the newer head. The two were not compared.

Web sources, used only where marked: flashthing pull request
[#4](https://github.com/JoeyEamigh/flashthing/pull/4) (the author's own test report), and
Nocturne issue [#33](https://github.com/usenocturne/nocturne/issues/33).

## 1. Saving what the dump misses

### What is in those areas

- `boot0` and `boot1` are separate hardware partitions of the eMMC. Each holds one
  spacer sector, then the first stage (BL2, 64 KiB), then the signed bundle with U-Boot
  ([FT: docs/emmc-layout.md#L15-L25](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L15-L25)).
  They are 4 MiB on Samsung parts and 2 MiB on Kioxia parts
  ([FT: python/flash_boot_partition.py#L48-L57](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L48-L57)).
- `reserved` is 64 MiB of the user area starting at sector 73728 (36 MiB)
  ([F: lib/src/partitions.rs#L27-L31](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L27-L31),
  [UB: include/emmc_partitions.h#L43-L61](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/emmc_partitions.h#L43-L61)).
  The vendor source places these inside it: the partition table at offset 0, the key
  area at 16 KiB (256 KiB long), eMMC test patterns at 3, 6 and 7 MiB, a device tree copy
  at 4 MiB and "DDR parameters" at 8 MiB
  ([UB: drivers/mmc/aml_emmc_partition.c#L115-L142](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/aml_emmc_partition.c#L115-L142),
  [UB: include/emmc_partitions.h#L58-L61, #L94-L114](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/emmc_partitions.h#L58-L114)). `(guess)`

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
  So step 1 of our flash is not a read, as `image/README.md` says today: it switches the
  guard off for the writes that follow.

**No upstream tool or doc gives a ready command that saves these three areas to files.**
Upstream documents the pieces. Both methods below are put together from those pieces
and are `(guess)` until run.

### Method A: burn mode, raw reads into RAM, then RAM to a file `(guess)`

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

Device commands, in order, each followed by reading that RAM range out to the file:

```
mmc dev 1 0                      select the user area
amlmmc key                       RAM flag; without it the read across the key area is refused
mmc read 0x13000000 <lba> <n>    in chunks, for sectors 0x12000 to 0x31FFF   -> reserved.raw (64 MiB)
mmc dev 1 1                      select boot0
mmc read 0x13000000 0 0x1000     -> boot0.raw (2 MiB); then 0x1000 more if the part is 4 MiB
mmc dev 1 2                      select boot1
mmc read 0x13000000 0 0x1000     -> boot1.raw; same
mmc dev 1 0                      always end on the user area
```

Notes:

- Send `amlmmc key` after `mmc dev 1 0`, the order flashthing uses
  ([F: lib/src/aml.rs#L1075-L1076](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1075-L1076)).
  The vendor init code clears the flag when it runs
  ([UB: drivers/mmc/mmc.c#L1882-L1894](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L1882-L1894)). `(guess)`
- Boot partition size: a read past the end fails with `MMC: block number ... exceeds
  max` ([UB: drivers/mmc/mmc.c#L319-L325](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/mmc.c#L319-L325)),
  so trying sectors `0x1000` to `0x1FFF` tells 2 MiB from 4 MiB. The EXT_CSD read
  `amlmmc ext_csd 1 226` gives the same answer (16 means 2 MiB, 32 means 4 MiB), and
  `amlmmc ext_csd 1 179` should show `0x11`, meaning the ROM starts from `boot1`
  ([S: uboot-command-reference.txt#L144](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/uboot-command-reference.txt#L144),
  [FT: docs/emmc-layout.md#L38-L40](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L38-L40)).
  **The same command with a third number writes that EXT_CSD byte**
  ([S: uboot-command-reference.txt#L145](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/uboot-command-reference.txt#L145)).
  A script must never pass one.
- This needs a small script. On Windows it has to live beside `windows_fix.py`, which
  today allows only `--find_device`, `--dump_device` and `--dump_partition`. The script
  must contain no write command at all, and a person runs it.
- At the speed upstream measured for this path, about 545 KB/s, 64 MiB takes about two
  minutes ([S: Readme.md#L51-L52](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/Readme.md#L51-L52)).

### Method B: copy from the running Debian system `(guess)`

The device runs the Debian kiosk now, with SSH. Linux can read the same sectors with
`dd`: sectors 73728 to 204799 of `/dev/mmcblk0`, and the two boot devices
`/dev/mmcblk0boot0` and `/dev/mmcblk0boot1`, then `sha256sum` on the device and a copy to
the PC. This touches no USB burn mode at all. Not checked: whether the kiosk's vendor
kernel shows the boot devices, and whether it guards the key area the way the vendor
U-Boot does. If a read fails or returns only zeros for the key area, say so and rely on
method A for that part.

### How to verify the copies

Reading twice with the same method is not enough. If `mmc read` fails quietly, the RAM
still holds the previous chunk, and two runs would agree on the same wrong bytes
(`superbird-tool` ignores failed device commands, see
[nocturne-flash.md](nocturne-flash.md)). So:

1. Read everything twice with method A, power-cycling into burn mode between runs, and
   compare SHA-256. Then compare with method B. Two different methods that agree is the
   real proof.
2. `reserved.raw` must start with the bytes `MPT` followed by the version text
   `01.00.00` ([FT: docs/emmc-layout.md#L118-L122](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L118-L122)).
3. `boot0.raw` and `boot1.raw` should be identical to each other in their first 2 MiB,
   because the vendor writes the same image to both
   ([FT: docs/emmc-layout.md#L35-L37](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L35-L37)). `(guess)` for this device, whose history we do not fully know.
4. Bytes 512 onward of `boot1.raw` should equal the start of the backup's
   `bootloader.dump` (same image, shifted by one sector). The 64 KiB from byte 512 should
   hash to the stock BL2 value Terbium pins, `d6aad144...3049`
   ([T: scripts/build-stock-archive.mjs#L27](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/scripts/build-stock-archive.mjs#L27)).
5. The three files must differ from each other in the expected way: a `reserved.raw`
   that hashes the same as a boot file means a stale read.

What each proves: 1 and the cross-check prove the bytes are stable and really came from
storage. 2 to 4 prove they are the right areas. None proves a restore of them works.

## 2. How people go back to stock

| Route | Writes | Needs | After our flash? | Upstream test |
| --- | --- | --- | --- | --- |
| Terbium "Factory Reset to Spotify" archive, stock 8.2.5 | recovery image at sector 0 (64,000,000 bytes), every stock partition by raw sector, zeroed `settings` and `data`, the stock partition table at sector 73728, stock bootloader to the user area, `boot0` and `boot1` | nothing on the device: all raw sectors | yes, by design ("restores the original partition table") | over fastboot: yes. Over burn mode: not stated |
| `flashthing-cli --stock <dump folder>` in burn mode | each partition by name, then env | the stock partition table | probably not by itself | not stated |
| `flashthing-cli --unbrick` in burn mode | a bundled recovery image from sector 0 | nothing | yes (raw) | not stated for burn mode |
| `superbird-tool --restore_device <folder>` | env, named partitions, bootloader | the stock partition table | no, until the table is back | used by this project on a stock-layout device |
| `flash_boot_partition.py stock` | stock image to `boot0` and `boot1` only | burn mode | yes (raw, separate hardware partitions) | "the proven flash path" |

Details:

- **Nocturne's own instruction** is one line: "Use a tool of your choice
  (`flashthing-cli` with stock firmware, or Terbium for the old Buildroot path) to flash
  stock or a different firmware"
  ([N: README.md#L68-L70](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/README.md#L68-L70)).
  yocto-superbird's README documents flashing only, no way back
  ([B: README.md#L62-L71](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/README.md#L62-L71)).
  Neither repo has a stock-restore script at the pinned commits.
- **The factory reset archive.** Terbium's default manifest offers "Factory Reset to
  Spotify", version 8.2.5, with a download address, size 297,850,536 bytes and SHA-256
  `e7496a7faa091719de1f27c18abdac1366ffac722dfbc47ebeed84a40a51ec99`
  ([T: static/manifests/default.json#L7, #L36-L43](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/static/manifests/default.json#L36-L43)).
  Its step list uses only `writeUserArea` and `writeBootPartition`
  ([T: firmware/stock/meta.json#L7-L108](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/firmware/stock/meta.json#L7-L108)),
  the two step types our own image uses, so `flashthing-cli <archive>.zip` runs it in
  burn mode with no flag. The build script checks that the boot image carries the stock
  BL2 and that the recovery image has a fixed hash
  ([T: scripts/build-stock-archive.mjs#L17-L27, #L75-L98](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/scripts/build-stock-archive.mjs#L17-L27)).
  The archive itself was not downloaded or opened.
- **Tested how.** The flashthing author's pull request says: "full stock 8.2.5 restore:
  twice, incl. from an all-zero eMMC", "bootloader restore: from an all-zero eMMC, both
  hwparts", and `unbrick`, each confirmed by a cold power cycle. That table is for the
  **fastboot** transport ([flashthing PR #4](https://github.com/JoeyEamigh/flashthing/pull/4), web).
  Fastboot is banned here by AGENTS.md rule 3, so we do not use that transport. The
  burn-mode alternative is the same archive through `flashthing-cli` without
  `--fastboot`, or Terbium with its burn-mode setting switched on (its default is
  fastboot, see [nocturne-flash.md](nocturne-flash.md)). It sends the same raw
  `mmc write` commands a Nocturne install sends
  ([F: lib/src/aml.rs#L1023-L1053, #L1056-L1153](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1023-L1053)).
  That this archive was run over burn mode is not stated anywhere we read. `(guess)` that it works.
- **Why the name-based routes fail first.** `--stock` starts with `amlmmc part 1` and
  then writes by partition name
  ([F: lib/resources/stock-meta.json#L10](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/resources/stock-meta.json#L10),
  [F: lib/src/aml.rs#L1268-L1287](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1268-L1287)).
  The vendor program builds its name table from the table in `reserved` or from a device
  tree; with neither it reports "no LPT source" and name lookups fail
  ([UB: drivers/mmc/aml_emmc_partition.c#L1254-L1288](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/drivers/mmc/aml_emmc_partition.c#L1254-L1288),
  [FT: docs/flash-howto.md#L253-L256](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md#L253-L256)). `(guess)`
  The fastboot path avoids this by using fixed sector numbers
  ([F: lib/src/fastboot/flash.rs#L490-L514](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/fastboot/flash.rs#L490-L514)).
- **`flash_boot_partition.py stock`** rebuilds the stock boot image from
  `stock.bootloader.bin`, shipped in that repo and described as "common stock firmware,
  identical across units", and writes it to both boot partitions
  ([FT: README.md#L138-L144, #L208-L222](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/README.md#L208-L222),
  [FT: docs/flash-howto.md#L163-L172](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md#L163-L172)).
  It stops with an error if the device answers "fail"
  ([FT: python/flash_boot_partition.py#L183-L189](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L183-L189)).
- **Other stock images.** yocto-superbird keeps a stock `bootloader.dump` and two FIP
  dumps in its tree with pinned hashes
  ([B: superbird-stock-firmware.bb#L14-L16](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-stock-firmware/superbird-stock-firmware.bb#L14-L16)).
  Community guides point to thingify.tools for full stock dump folders to use with
  `--restore_device` (web search results only, pages not opened).

## 3. Is anything in `reserved`, `boot0` or `boot1` unique to this device?

- **Serial number and Bluetooth address: no, they are in eFuses.** The board layer reads
  both from the chip's eFuse cells at every boot
  ([B: superbird-init.sh#L19-L29](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-init/files/superbird-init.sh#L19-L29),
  [B: meson-g12a-superbird.dts#L356-L379](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-kernel/linux/linux-superbird/meson-g12a-superbird.dts#L356-L379)),
  and the mainline U-Boot reads the serial from eFuse and says it "matches what stock adb
  reports"
  ([SBU: board/amlogic/spotify-carthing/spotify-carthing.c#L36-L48](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L36-L48),
  [SBU: README.md#L36](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/README.md#L36)).
- **`boot0` and `boot1`: no.** Upstream calls the stock bootloader image "identical
  across units" and ships one copy for everybody (section 2). The spacer sector in front
  is rebuilt from constants and the first stage does not even read it
  ([FT: docs/emmc-layout.md#L91-L106](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L91-L106)).
  The signing key hash is fused, not stored on eMMC
  ([FT: docs/secure-boot.md#L11-L19](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/secure-boot.md#L11-L19)).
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
  73760 to 74271) with the same bytes on every device. The flashthing author reports
  stock 8.2.5 restored twice from an all-zero eMMC and confirmed by a cold power cycle
  (PR #4, web). The one "Bricked" issue on Nocturne's tracker got the answer "flash again"
  and a note about dead backlights; no outcome was posted (issue #33, web). We found no
  report of a function lost after a generic restore. That is absence of reports, not
  proof. We also did not find anyone who checked Spotify login, which no longer matters
  for a discontinued product but is the kind of thing a device key would serve. `(guess)`

So: losing `boot0` and `boot1` is harmless, losing the partition table is harmless,
and the key area is the only part where a raw copy protects something we cannot
otherwise get back.

## 4. Failure analysis of the four steps

Background facts used below:

- The ROM checks the buttons and USB before it reads any eMMC content. With both boot
  partitions wiped, or a damaged first stage, it lands in USB mode by itself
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
  It stops on the first device answer without "success"
  ([F: lib/src/aml.rs#L857-L887](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L857-L887)).

| Cut during | State of the device | What it does at next power-on | Recovery |
| --- | --- | --- | --- |
| Before step 1 (loading the RAM program) | nothing written | starts Debian as now | unplug 10 s, start again |
| 1: `amlmmc key` | nothing written, RAM flag only | starts Debian | start again |
| 2: write `boot0` (one 2 MiB write) | `boot0` partly new; `boot1` and user area untouched | starts Debian: ROM uses `boot1`, first stage finds the old table and `fip_a` `(guess)` | start again |
| 3: write `boot1` | `boot0` new; `boot1` partly written | if the first 64 KiB of `boot1` landed: starts Debian as above. If not: no valid first stage, so the ROM goes to USB mode by itself or needs buttons 1+4 ([FT: docs/boot-chain.md#L131-L134](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/boot-chain.md#L131-L134)) | buttons 1+4, start again; or `flash_boot_partition.py stock` to keep Debian |
| Between 3 and 4 | both boot partitions new, user area old | starts Debian: the old table and `fip_a` still win `(guess)` | start again, or `flash_boot_partition.py stock` |
| 4, after its erase, before data | first 1.43 GB of the user area erased, including `reserved` and its key area | first stage falls through to `boot0`, mainline U-Boot starts, finds no partitions, restarts in a loop ([SBU: spotify-carthing.c#L981-L992](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L981-L992)) `(guess)` | buttons 1+4, run our archive again, or the factory reset archive |
| 4, partway through the image | new table present, partitions partly filled | boot attempts fail; U-Boot counts down tries and swaps between slots a and b forever, which upstream calls "an acceptable soft-brick" ([SBU: spotify-carthing.c#L916-L921](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L916-L921)) | same |
| After 4, first boot | image complete; `data` partition is created at first boot ([B: superbird-provision.sh#L31-L33](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-provision/files/superbird-provision.sh#L31-L33)) | a cut here leaves a half-made partition table entry | buttons 1+4, run our archive again |

Points that matter:

- Step 4 with `sparse` first sends one `mmc erase` over the whole image span, then
  writes only non-zero chunks, each retried up to three times
  ([F: lib/src/aml.rs#L1080-L1095, #L1127-L1153](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1080-L1095)).
  The key area is gone at that erase, before a single byte of our image is on the
  device. That is the moment after which only the raw copy has it.
- Every state above still has the ROM. Upstream's two statements: "The mask ROM USB Mode
  path is always available regardless of eMMC state", and "Empirically verified by
  wiping the eMMC user area down to zeros and re-flashing everything from USB"
  ([FT: docs/emmc-layout.md#L155-L157](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md#L155-L157),
  [FT: README.md#L208-L222](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/README.md#L208-L222)).
- A bad bundle (FIP) cannot block the ROM. The ROM only checks the first stage, which we
  do not change: our boot image keeps the stock 64 KiB and replaces what comes after
  ([FT: python/flash_boot_partition.py#L119-L136](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/python/flash_boot_partition.py#L119-L136)).
  A bundle that hangs is cured by a power cycle with the buttons held.
- With the mainline bootloader in place the buttons still work the same way: the ROM
  latches "buttons 1+4 held" before U-Boot runs, and U-Boot even shows a help screen if
  the ROM wanted USB but the cable did not answer
  ([SBU: spotify-carthing.c#L340-L394](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L340-L394)).
  That screen also tells us the one soft way USB mode "fails": a bad cable or port, after
  which the ROM just starts from eMMC.

What could make USB mode unreachable, or recovery impossible:

| Cause | Part of our flash? | Notes |
| --- | --- | --- |
| eFuse write | no | The vendor program has `efuse write`, `secure_boot_set`, `password_set` and more ([UB: common/cmd_efuse.c#L34-L47](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_efuse.c#L34-L47)); the mainline U-Boot has `sm efusewrite`, on by default for this chip family ([SBU: cmd/meson/sm.c#L179](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/cmd/meson/sm.c#L179), [SBU: cmd/Kconfig#L3208-L3211](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/cmd/Kconfig#L3208-L3211)). Neither runs unless typed. The mainline board code only reads eFuses. Whether a fuse on this chip can switch USB mode off was not found |
| eFuse write from Linux | no | Our kernel has the eFuse driver on ([B: superbird.cfg#L121-L126](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-kernel/linux/linux-superbird/superbird.cfg#L121-L126)) and the device tree node has no `read-only` mark ([B: meson-g12a-superbird.dts#L367-L379](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-kernel/linux/linux-superbird/meson-g12a-superbird.dts#L367-L379)). In mainline Linux that driver can write, so root on our image could damage the serial or Bluetooth address `(guess: from memory of the mainline driver, not opened)`. Our image has a root login with no password over USB |
| Permanent eMMC write protection | no | The vendor program has `amlmmc write_protect` ([S: uboot-command-reference.txt#L148-L149](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/uboot-command-reference.txt#L148-L149)). A locked bad boot image could not be replaced, though RAM loading over USB would still work `(guess)` |
| `fastboot flashing unlock` | no | AGENTS.md rule 3. Mechanism not researched here |
| Hardware | no | dead port, cable, buttons, eMMC wear. Not fixable by software |

Does anything write outside the eMMC? No eFuse write was found in flashthing's steps,
the vendor burn commands they send, the mainline board code or the board layer's
scripts. The mainline side writes: its environment file on the `env` partition (the try
counters, every boot,
[SBU: spotify-carthing.c#L963-L970](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L963-L970)),
and reboot-reason registers that lose their value with power
([FT: tfa/README.md#L20-L22](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/tfa/README.md#L20-L22)).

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
**The test ends there: look at the screen, unplug.** Every documented next step (boot a
kernel from RAM, run a U-Boot command) is a fastboot-protocol command, which AGENTS.md
rule 3 bans as written. There is no burn-mode alternative for that part, because this
U-Boot does not speak the Amlogic burn protocol.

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
RAM load, not a read. It needs the wrapper extended or a Linux host.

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

| Leg | Route | Tool | Files and where they come from | Status |
| --- | --- | --- | --- | --- |
| (a) Debian now → Yocto | USB mode, then `flashthing-cli superbird-bsp-image-superbird-flashthing.zip` (burn mode, no flags) | flashthing-cli | the zip, from our build | tested upstream as the normal install of yocto-superbird and Nocturne images from a stock-layout device ([B: README.md#L62-L71](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/README.md#L62-L71)). Starting from the Debian kiosk state, and from Windows: inferred |
| (b) Yocto → factory stock | USB mode, then `flashthing-cli 8.2.5_stock.zip` (burn mode) | flashthing-cli, or Terbium with its burn-mode setting on | the factory reset archive, from the address and SHA-256 in Terbium's manifest (section 2) | documented. The same archive is tested over fastboot (PR #4). Over burn mode: inferred |
| (b') fallback if (b) fails partway | `flash_boot_partition.py stock`, then write `reserved.raw` back to sector 73728 with raw `mmc write`, replug, then `superbird-tool --restore_device` with a stock dump folder | fip-tools, a small raw-write script, superbird-tool | `stock.bootloader.bin` from the fip-tools repo; `reserved.raw` from section 1; a stock dump folder | first part "proven flash path" upstream; the raw write of `reserved` and the combination: inferred |
| (c) stock → owner's backup | USB mode, `superbird-tool --restore_device <backup folder>` as in `docs/setup-device.md` step 6 | superbird-tool | the owner's hash-matched dump | done once by this project on this device (restore read back identical). After a factory reset archive: inferred, but the layout is the same stock layout |
| (c) stock or backup → Debian kiosk | `docs/setup-device.md` step 7 | superbird-tool | the kiosk release folder | done by this project |
| (c') Yocto → backup directly | not possible in one step: the backup restore needs the stock partition table. Do (b), then (c) | | | inferred |
| key area back, if ever wanted | raw write of the 512 sectors 73760 to 74271 from `reserved.raw`, after `amlmmc key` | a small raw-write script | `reserved.raw` | inferred. Only possible if section 1 was done |
| (d) anything → Yocto again | same as (a) | flashthing-cli | the zip | same as (a). Re-flashing a device already on this layout is how upstream developers iterate: documented |

Notes:

- Leg (b) writes `boot0`, `boot1`, the user-area bootloader and `reserved`. Under
  AGENTS.md rule 2 it needs the owner's approval like any other such flash, and it is
  covered by the same copies.
- Leg (b) leaves the device at stock 8.2.5 with empty settings. The owner's backup is a
  different firmware state (it ran DeskThing), which is why (c) is a separate leg.
- Leg (c) with `bootloader.dump` left out, as `docs/setup-device.md` does it, keeps
  whatever bootloader leg (b) wrote, which is stock. Good.
- Every leg starts from USB mode, so every leg depends on the same thing: buttons 1+4
  and a USB port that holds the connection.

## 7. What is still unknown, and the smallest checks

Read-only and PC-only checks first.

| # | Unknown | Smallest check | Touches the device? |
| --- | --- | --- | --- |
| A | Is the owner's `bootloader.dump` the common stock image? | SHA-256 of the file, compare with `4def1db4...428e` ([B: superbird-stock-firmware.bb#L14](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-stock-firmware/superbird-stock-firmware.bb#L14)). A mismatch is not alarming (a different firmware version), but then keep his copy as the one to restore | no |
| B | Is our `superbird-boot.bin` well formed? | size is 2,097,152 bytes; the 64 KiB from byte 512 hash to `d6aad144...3049` (section 1); `sfdisk --json` on the `.wic` lists env, boot_a, root_a, boot_b, root_b, bandaid | no |
| C | Is the factory reset archive what the manifest says? | SHA-256 of the download against `e7496a7f...ec99`; list its files against the step list | no |
| D | Does `flashthing-cli` work from the flashing PC? | USB mode, then `flashthing-cli --bulkcmd "amlmmc part 1"`. It loads the RAM program and prints the partition table. Sends no write | read-only |
| E | Boot partition size and which one the ROM uses | `amlmmc ext_csd 1 226` and `amlmmc ext_csd 1 179`, two numbers only | read-only |
| F | Raw copies of `reserved`, `boot0`, `boot1` | section 1, two methods | read-only |
| G | What is in the key area? | look at bytes 16 KiB to 272 KiB of `reserved.raw`: all zeros or all `0xFF` means nothing was ever stored there | no (uses F) |
| H | Does the vendor kernel guard the key area or hide the boot devices? | falls out of method B in section 1 | read-only |
| I | Does our signed bootloader start on this unit? | section 5, stop at the FASTBOOT screen; hash a partition dump before and after | RAM only |
| J | Does the burn-mode program see a partition table on a mainline-layout device? | only answerable after a flash: `flashthing-cli --bulkcmd "amlmmc part 1"` in USB mode. Decides whether name-based tools work without the archive | read-only, later |
| K | Does the factory reset archive work over burn mode? | ask upstream (flashthing or Nocturne) whether anyone ran it without fastboot. Otherwise only leg (b) itself answers it | no |
| L | Can Linux on our image write eFuses? | read the eFuse driver source for the pinned kernel; if yes, add `read-only` to that node in our layer | no |

## Not verified

- Nothing here was run. No command in this file has been tried by this project unless a
  row in section 6 says so.
- The vendor program in the device's RAM matching `spsgsb/uboot` at the cited commit.
  Everything marked `UB:` depends on it. `(guess)`
- Methods A and B in section 1. No upstream tool saves these areas; the command
  sequences are ours.
- That `amlmmc key` is needed for raw reads on this device, and that its flag survives
  until the reads (the order of commands matters).
- The contents of `unbrick.bin`, `mpt.bin` and the 8.2.5 archive. Not downloaded. That
  the recovery image covers the key area is arithmetic from its size.
- That the factory reset archive runs over burn mode. Upstream's test table is for
  fastboot.
- That the device starts Debian again after a cut in steps 2 or 3. It follows from the
  first stage's search order, which upstream observed on stock FIPs; whether the kiosk
  image left `fip_a` and the partition table as the first stage expects was not checked.
- That the first stage tries `boot1` after a bad `boot0` bundle: upstream calls it
  "implied, not directly tested".
- Whether any eFuse on this chip can disable USB mode, and what `fastboot flashing
  unlock` does on the stock bootloader.
- Whether the mainline Linux eFuse driver in the pinned kernel can write. From memory,
  not from the source.
- The key area's purpose. No source says what stock firmware stores there.
- `flashthing-cli` on Windows. Its author has no Windows machine
  ([F: README.md#L55-L61](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/README.md#L55-L61));
  the driver script that README suggests was not read.
- `superbird-fip-tools` at `b1992a1`, the commit our build uses, against the docs at
  `a1696cf`.
- The thingify.tools stock dumps and the iFixit guide: seen in search results only.
- The device's history before the owner's dumps. If an earlier flash already ran a
  recovery image, the key area on the device is already generic.

## Checks already run (2026-12-21, on the PC only)

- **A, on the owner's backup.** The two dumps' `bootloader.dump` files have the same hash
  as each other and are 2,097,152 bytes. That hash is not the value pinned upstream, and
  it could not be: upstream's file is 4 MiB. So the whole-file comparison says nothing, and
  the owner's copy stays the one to restore.
- **B, on our build.** `superbird-boot.bin` is 2,097,152 bytes. Its 64 KiB from byte 512
  are identical to the first 64 KiB of the owner's `bootloader.dump`: our boot file
  carries the same first stage this device already runs. Neither hashes to the value
  Terbium pins (`d6aad144...3049`); why is not known, and Terbium's script was not read
  past the constant. The `.wic` partition table lists `env`, `boot_a`, `root_a`, `boot_b`,
  `root_b` and `bandaid` at the expected blocks.
- Every GitHub link in this file was fetched at its commit and each line range exists.
