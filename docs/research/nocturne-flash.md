# What a Nocturne flash writes (research for #29)

Question: when someone flashes a Spotify Car Thing (codename superbird) — Nocturne,
Terbium, the Debian kiosk image, or a backup restore — what does the flash overwrite,
what does our backup miss, and how do we get back?

Answered from source files only: nothing was downloaded, built, run or flashed, and no
device was touched. Licences for anything #25 would reuse:
[flash-licences.md](flash-licences.md).

## For an owner of one device

| Route | Overwrites | Leaves |
| --- | --- | --- |
| Nocturne first flash (`flashthing-cli`, or the Terbium button) | `boot0` and `boot1` (vendor boot image); then the user area from LBA 0 down ~1.3 GiB: new GPT, its own `env` partition, new `boot`/`root` slots, and everything stock in the way — the stock env area, `reserved`, `cache`, both FIP copies, `logo`, both `dtbo`s, both `vbmeta`s, both `boot`s, both `system`s, `misc`, the start of `settings`; then a `bandaid` partition | stock `data` |
| Terbium button on Nocturne's page | the same manifest, so the same writes — but its runner defaults to fastboot, which AGENTS.md rule 3 bans | stock `data` |
| Debian kiosk (`superbird-tool --restore_device`) | stock env first, then the named stock partitions, plus `data`/`settings` if the folder carries them; and if the folder holds a `bootloader.dump`, a bootloader write last — the user-area mirror and, as the device program treats that write, `boot0` and `boot1` too (guess: inferred from the published vendor U-Boot) | `reserved` |

The backup misses `reserved`. `--dump_device` saves the bootloader, env, the stock
partitions and data, never `reserved`, and the tool refuses to read it ([S: superbird_device.py#L410-L412](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L410-L412)).
In it sit the Amlogic partition table and a hardware-guarded key area ([FT: docs/emmc-layout.md](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md)),
and whether the key area holds anything unique to one device is unknown. No dump reads
`boot0`/`boot1` either.

A finished run is not proof. The tool ignores a failed `amlmmc` command ([S: superbird_device.py#L215, #L295-L323](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L295-L323)),
so errors can end "complete". Dump twice, compare hashes, and take raw `mmc read`
copies of `reserved`, `boot0` and `boot1` yourself — no dump tool does that for you.

Getting back: upstream documents a way, and reports testing it; this project has not.
Mask ROM USB mode survives any wipe (buttons 1+4 at boot, then `--burn_mode`), burn
mode can rewrite `boot0`/`boot1` (`python/flash_boot_partition.py stock`), and with
the partition table gone — which a Nocturne flash overwrites — only raw writes work,
not the name-based tools (section 4). Everything here is untested by us; the full list
is section 7.

## Sources

| Repo | Commit | Why this one |
| --- | --- | --- |
| `usenocturne/nocturne` | `fda77b69735f5be8c82d99898adacb749baa85ba` | the image build, in `image/`. `N:` |
| `JoeyEamigh/yocto-superbird` | `bcba74441aa9e35b3a07cc8f087277e8281a5a46` | Nocturne pins it in [N: image/kas/nocturne.yml#L32-L38](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/kas/nocturne.yml#L32-L38). `B:` |
| `JoeyEamigh/flashthing` | `80146130826532482d703d8f351fb2aede0bf54a` | named by [N: README.md#L44](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/README.md#L44) and [N: image/README.md#L18](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/README.md#L18). `F:` |
| `addidotlol/terbium` | `419da73c8f6f9103e52fa64bf64db7408522c183` | the web flasher behind the page. `T:` |
| `ThingLabsOSS/superbird-tool` | `da05fb49f7ebb2d0aebff128d3e197fd087d1709` | the one [docs/setup-device.md](../setup-device.md) tells you to use. The Debian kiosk README names `github.com/bishopdynamics/superbird-tool` instead ([D: README.md#L98](https://github.com/bishopdynamics/superbird-debian-kiosk/blob/9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f/README.md#L98)); we read the ThingLabsOSS one, not that fork. `S:` |
| `bishopdynamics/superbird-debian-kiosk` | `9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f` | the image in step 4 of [docs/setup-device.md](../setup-device.md). `D:` |
| `spsgsb/uboot` | `fd61b37038ab815bf62a62fc1231f3df2ff68334` | published vendor U-Boot, Spotify's fork. That the program running on the device in burn mode matches it is an inference — everything from it is `(guess)`. `UB:` |
| `ThingLabsOSS/superbird-fip-tools` | `a1696cfec849223134e55e85d5ba273f149addf3` | the burn-mode toolchain behind the flashers, with the recovery docs. `FT:` |

Links below use those prefixes for the repo at that commit.

## 1. What the Nocturne flash sends

Nocturne's image inherits `flashthing` ([N: image/meta-nocturne/recipes-core/images/nocturne-glucose-image-mainline.bb#L4-L7](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/recipes-core/images/nocturne-glucose-image-mainline.bb#L4-L7)),
so its manifest is five steps ([B: meta-superbird/classes/nocturne-mainline-flashthing.bbclass#L87-L95](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/nocturne-mainline-flashthing.bbclass#L87-L95)):

| # | Step | Writes |
| --- | --- | --- |
| 1 | `key` (`amlmmc key <24 hex>`) | a vendor unlock |
| 2 | `writeBootPartition` hwpart `1`, `superbird-boot.bin` | **eMMC boot partition `boot0`** |
| 3 | `writeBootPartition` hwpart `2`, same file | **eMMC boot partition `boot1`** |
| 4 | `writeUserArea` lba `0`, sparse, `superbird-sparse-remap-patch.py --emit-padded`, whole `.wic` | user area from LBA 0 up (~1.3 GiB, geometry guess), whole erase groups inside the span |
| 5 | `bandaid` partition | a tiny FAT with `boot.scr` |

The new layout starts over from LBA 0: GPT, a small `env` partition, `boot_a`,
`root_a`, `boot_b`, `root_b`, `bandaid`
([N: image/meta-nocturne/files/wic/nocturne-gxl-internal.wks.in#L5](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/files/wic/nocturne-gxl-internal.wks.in#L5)).
So it overwrites the stock env area (first sector of the 116 MiB mark, [F: lib/src/partitions.rs#L37-L40](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L37-L40))
as raw blocks, writes its own new env partition with the boot config
([B: nocturne-mainline-flashthing.bbclass#L91](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/nocturne-mainline-flashthing.bbclass#L91)),
and rewrites `boot0` and `boot1`; the env-only flasher Nocturne also ships
([#L124-L141](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/nocturne-mainline-flashthing.bbclass#L124-L141))
writes that new partition too. On the stock table the span covers everything listed in
the opening table and stops above `data`, which starts at 1590 MiB
([F: lib/src/partitions.rs#L103-L123](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L103-L123)).
It also covers `reserved` — that is what breaks the name-based tools later (section 4).

Terbium reads the same manifest from the same archive. Its runner defaults to fastboot
(`useBurnMode` starts false, [T: src/lib/settings.svelte.ts#L21](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/settings.svelte.ts#L21)),
so the default click issues `fastboot flash` commands AGENTS.md rule 3 bans, and its
two boot-partition writes are conditional on a size check at 2 MiB we could not confirm
`superbird-boot.bin` passes ([T: src/lib/flasher/fastboot-runner.ts#L295-L303](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L295-L303)).
The burn-mode setting runs the same burn commands instead
([T: src/lib/flasher/burn-mode-runner.ts#L83-L84](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L83-L84)).
Neither runner can read or dump — both throw on any read step
([T: fastboot-runner.ts#L172-L174](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L172-L174))
— so a Terbium flash backs nothing up.

## 2. What the device does with a bootloader write

`amlmmc write ... bootloader` does not write one place. It calls
`amlmmc_write_bootloader(dev, AML_BL_ALL, ...)`, and `AML_BL_ALL` means user area,
`boot0` **and** `boot1` ([UB: common/cmd_aml_mmc.c#L982-L984, #L459-L523](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L459-L523),
[UB: include/amlogic/aml_mmc.h#L12-L16](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/include/amlogic/aml_mmc.h#L12-L16)).
The data starts at block 1 of each target, block 0 being the info sector; a failing
target stops the rest, so one bad target leaves the others untouched — and the whole
thing returns an error code most callers ignore.

Size limit: the boot areas are 4 MiB on Samsung S40004 parts and 2 MiB on Kioxia
004GA0 parts, measured on seven devices ([FT: docs/flash-howto.md](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md)),
so a 4 MiB `bootloader.dump` starting at block 1 cannot fit a 2 MiB part and the
vendor program reports `MMC: block number ... exceeds max`.

Who sends it: `flashthing-cli --stock` (burn mode) issues `amlmmc write bootloader`
per chunk and logs any error as an "expected timeout" at debug level, invisible by
default ([F: lib/src/aml.rs#L1266-L1284](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1266-L1284)).
`superbird-tool --restore_device` with a `bootloader.dump` in the folder does it on
the legacy transfer path ([S: superbird_device.py#L843-L850](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L843-L850));
its default fast path sends `download store bootloader` instead, truncating the file
to 2 MiB ([S: #L628-L644, #L661](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_device.py#L628-L661)),
whose handler is not in the published source — that it also reaches all three targets
is part of the same `(guess)`. Either way, `--stock`, and `--restore_device` when the
folder holds a dump, attempt the user mirror **and** `boot0` and `boot1`.

## 3. The Debian kiosk route

`superbird-tool --restore_device` writes env first, then the named partitions, then
`data`/`settings`, and the bootloader last ([S: superbird_tool.py#L360-L407](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L360-L407)).
It does not write `reserved`. The kiosk README's procedure is to restore a full
`--dump_device` folder with it ([D: README.md#L95-L105](https://github.com/bishopdynamics/superbird-debian-kiosk/blob/9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f/README.md#L95-L105)),
and such a folder holds `bootloader.dump`, so that last step runs — with the three
targets and the silent-error behaviour of section 2. Its `Flashing bootloader failed`
message appears only when the file is missing; a failed `amlmmc` write never reaches
that handler, it is swallowed by the ignore list, and the run prints "Device restore
complete".

Env is not optional on this route: the kiosk's `env_switchable.txt` sets `avb2=0` and
carries the only Debian boot entry, `root=/dev/mmcblk0p18` ([D: files/env/env_switchable.txt#L5, #L44, #L54-L56](https://github.com/bishopdynamics/superbird-debian-kiosk/blob/9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f/files/env/env_switchable.txt#L44)),
while `superbird-tool`'s stock env has `avb2=1` and no Debian entry ([S: stock_env.txt#L4](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/stock_env.txt#L4)).
Restoring boot, system and data without the kiosk's env cannot boot Debian.

## 4. Getting back

Upstream documents this and reports testing it; we have run none of it. Mask ROM is
in the die: USB mode comes up even after the user area is zeroed or `boot0`/`boot1`
are wiped — buttons 1+4 held at power-on, `1b8e:c003`, then `--burn_mode` — and the
README says the full path was "empirically verified by wiping the eMMC user area down
to zeros and reflashing everything from USB" ([FT: README.md, "Recovery"](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/README.md)).
In burn mode, `python/flash_boot_partition.py stock` restores `boot0` and `boot1`
from shipped stock images, and the boot ROM reads `boot1` on shipped devices ([FT: docs/flash-howto.md, "Recovery"](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md),
[FT: docs/emmc-layout.md](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/emmc-layout.md)).

The catch for us: every name-based command resolves partitions through the Amlogic
partition table, which lives in `reserved` — and a Nocturne flash overwrote it. FT's
howto records such commands failing `Cannot find dev` afterwards ([FT: docs/flash-howto.md, "Common pitfalls"](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/docs/flash-howto.md)).
So `--restore_device` and `flashthing-cli --stock` probably cannot undo a Nocturne
flash; undoing it means raw writes, by hand or by `flash_boot_partition.py`, from
verified copies — including of `reserved`, which no dump gives you (opening section).
`flashthing-cli --unbrick` writes the user area only and restores nothing in the boot
partitions ([F: lib/src/aml.rs#L1384-L1416](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1384-L1416)).

## 5. Starting from RAM, no storage write

`superbird-tool --burn_mode [CUSTOM_FIP]` loads a custom signed FIP into RAM instead
of the vendor's burn-mode program — it starts only from mask ROM, and must be signed
with a key matching the SoC's fused hash ([S: superbird_tool.py#L207-L227, #L513-L518](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L207-L227)).
`--boot_adb_kernel A|B` boots a kernel with adb from the chosen slot, "(not
persistent)" per the tool's help. `fip-tool ramboot <fip>` does the same RAM burn load
from mask ROM in pure Go, hardware-verified ([FT: fip-tool/README.md#L43-L44](https://github.com/ThingLabsOSS/superbird-fip-tools/blob/a1696cfec849223134e55e85d5ba273f149addf3/fip-tool/README.md#L43-L44)).
None of the three writes to storage.

## 6. Recommendation for #25

Docs only; name `superbird-tool` and `flashthing-cli`, run nothing. Every route we
plan to document writes the bootloader or env, so rules 1 and 2 in AGENTS.md decide
it. This PR does not touch AGENTS.md; proposed wording, for the owner:

> **Rule 1.** Take a full dump before the first flash and keep it out of the repo.
> Take two dumps with `--dump_device` into two new folders and compare hashes file by
> file — the tool ignores some device errors, so one finished run is not proof. Also
> take raw `mmc read` copies of `reserved`, `boot0` and `boot1`; the dump does not
> save them.

> **Rule 2.** Never write the bootloader, `boot0`, `boot1`, env or `reserved`, except
> as part of a whole-image flash or restore that the owner approved and for which
> verified copies (rule 1) exist.

Rule 1's additions are forced by the findings: `reserved` and the boot partitions sit
outside every dump, and silent failures make single dumps untrustworthy. If rule 2
stays as written the strict route is out — it cannot boot the Debian kiosk, whose
Debian entry lives in its env (section 3). If the owner accepts these writes under
the wording above, the way back is section 4: real, upstream-tested, and still
unverified by us. Either way: no fastboot (rule 3 — note the Terbium button defaults
to it), backups before anything, no dumps or `keys/` committed.

## 7. Not verified

- The burn-mode program on the device matching `spsgsb/uboot` at the cited commit, and
  with it everything in section 2 including which regions `download store` writes — `(guess)`.
- Whether `superbird-boot.bin` clears Terbium's fastboot 2 MiB check (blob not opened).
- The ~1.3 GiB span: geometry arithmetic, not measured on a `.wic` file.
- Whether the `reserved` key area holds anything unique to one device.
- `libsuperbird`, the npm dependency behind Terbium's burn-mode runner, was not read.
- Whether the current kiosk release folder carries `bootloader.dump`.
- The `bishopdynamics/superbird-tool` fork the kiosk README names — its code was not read.
- The contents of the OTA `.swu` payload.
- Nothing was executed, built, opened or flashed. There is no hardware evidence here.
