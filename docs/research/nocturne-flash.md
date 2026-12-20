# What a Nocturne flash writes (research for #29)

Question: when someone flashes Nocturne onto a Spotify Car Thing (codename superbird),
which eMMC partitions are written, and are the bootloader or env partitions ever touched?

Answered from source files only. No archive, image or binary was downloaded, no code was
run, no device was touched, nothing was flashed.

Repos read, and the commit each citation points at:

| Repo | Commit read | Why this is the upstream |
| --- | --- | --- |
| `usenocturne/nocturne` | `fda77b69735f5be8c82d99898adacb749baa85ba` | The Nocturne project monorepo (org `usenocturne`, homepage `usenocturne.com`). The image build lives in its `image/` folder. |
| `JoeyEamigh/yocto-superbird` | `bcba74441aa9e35b3a07cc8f087277e8281a5a46` | The superbird board support layer. Nocturne pins this exact commit in its build config ([N: image/kas/nocturne.yml#L32-L38](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/kas/nocturne.yml#L32-L38)). |
| `JoeyEamigh/flashthing` | `80146130826532482d703d8f351fb2aede0bf54a` | The host-side flasher. Named by Nocturne's README ([N: README.md#L44](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/README.md#L44)) and by the image docs ([N: image/README.md#L18](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/README.md#L18)). |
| `addidotlol/terbium` | `419da73c8f6f9103e52fa64bf64db7408522c183` | The web flasher behind the "Flash with Terbium" button. The site's front page links to `github.com/addidotlol/terbium` ([T: src/routes/+page.svelte#L184-L188](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/routes/+page.svelte#L184-L188)) and its built-in manifest index names the same repo for issues ([T: static/manifests/default.json#L14](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/static/manifests/default.json#L14)). |
| `ThingLabsOSS/superbird-tool` | `da05fb49f7ebb2d0aebff128d3e197fd087d1709` | The burn-mode flasher our own setup doc starts with ([docs/setup-device.md#L5](../setup-device.md#L5)), and the one the Debian kiosk README tells you to flash with ([D: README.md#L98-L105](https://github.com/bishopdynamics/superbird-debian-kiosk/blob/9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f/README.md#L98-L105)). |
| `bishopdynamics/superbird-debian-kiosk` | `9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f` | The Debian kiosk image named in our setup doc ([docs/setup-device.md#L8](../setup-device.md#L8)). Its README is the flashing procedure ticket #2 follows. |

Link prefixes (always at the commit above):

- `N:` <https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba>
- `B:` <https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46>
- `F:` <https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a>
- `T:` <https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183>
- `S:` <https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709>
- `D:` <https://github.com/bishopdynamics/superbird-debian-kiosk/blob/9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f>

There are two ways people flash Nocturne: the "Flash with Terbium" button on the Nocturne
install page ([N: README.md#L39](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/README.md#L39)),
and `flashthing-cli` on a `*-superbird-flashthing.zip` from Releases
([N: README.md#L44](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/README.md#L44),
[N: image/Justfile#L42](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/Justfile#L42)
and [#L302-L303](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/Justfile#L302-L303)).
Both read the same `meta.json`, because the image build generates it. The web client is
`addidotlol/terbium`, read at the commit above: it opens the download for its `meta.json`
([T: src/lib/flasher/archive.ts#L124-L134](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/archive.ts#L124-L134))
and runs those steps in the browser, so the manifest is shared and the commands on the wire are
not. Its two runners are in section 2 under "Terbium".

## 1. The answer

**Does a Nocturne flash write the bootloader? YES.**
The `mainline-flashthing` class writes the eMMC boot hardware partitions: two
`writeBootPartition` steps, `hwpart: 1` (eMMC `boot0`) and `hwpart: 2` (eMMC `boot1`), both
with `superbird-boot.bin`
([B: meta-superbird/classes/mainline-flashthing.bbclass#L87-L91](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L87-L91)).
The manifest spec says `hwpart` 1 is `boot0` and 2 is `boot1`, and that the step writes at
LBA 0 of that hardware partition
([F: docs/meta.md#L85-L91](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/docs/meta.md#L85-L91)).
The flasher implements it as `mmc dev 1 <hwpart>` then `mmc write <ram> 0 <sectors>`
([F: lib/src/aml.rs#L1023-L1051](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1023-L1051)).
Nocturne turns this path on by inheriting the class
([N: image/meta-nocturne/recipes-core/images/nocturne-image-base.inc#L4](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/recipes-core/images/nocturne-image-base.inc#L4)),
and its class comment states the purpose: "signed FIP + BL2; written to boot0 + boot1"
([B: mainline-flashthing.bbclass#L4](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L4)).

**Does a Nocturne flash write env? YES.**
Two separate writes:

1. The disk image written at user-area LBA 0 contains an `env` partition, built as a rawcopy
   of `superbird-uenv.vfat`, so the env area is rewritten by that raw write
   ([B: mainline-flashthing.bbclass#L91](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L91),
   [N: image/meta-nocturne/files/wic/nocturne-mainline.wks.in#L5](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/files/wic/nocturne-mainline.wks.in#L5)).
2. Nocturne also builds an env-only flash zip. Its manifest has one step, `writeUserArea` at
   the `env` partition's own start LBA, writing `superbird-uenv.vfat`, and is described as
   "Env-only re-flash. Writes the env partition LBA range."
   ([B: mainline-flashthing.bbclass#L124-L141](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L124-L141)),
   run by `just flash-env`
   ([N: image/Justfile#L305-L307](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/Justfile#L305-L307)).

Wording note: env is rewritten as raw blocks here. The U-Boot `env default`, `setenv` and
`saveenv` commands do not appear in Nocturne's generated manifest. flashthing's own
`writeEnv` step loads env into RAM with `amlmmc env` plus `env import`
([F: lib/src/flash.rs#L378-L409](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/flash.rs#L378-L409)),
and `saveenv` appears only in flashthing's own stock-restore manifest
([F: lib/resources/stock-meta.json#L139-L147](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/resources/stock-meta.json#L139-L147))
and in its fastboot path when `save` is set
([F: lib/src/fastboot/flash.rs#L207-L231](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/fastboot/flash.rs#L207-L231)).
A `saveenv` is an env write, so any path that runs it writes env too.

A route we have already used is not exempt. `superbird_tool.py --restore_device`, the command
[docs/setup-device.md#L8](../setup-device.md#L8) tells us to flash the Debian kiosk with, writes
env itself and then tries the `bootloader` partition last. See "The Debian kiosk route" in
section 2.

## 2. Every partition written by a Nocturne first flash

Manifest order. Everything runs in Amlogic burn mode over USB
([F: docs/meta.md#L48-L61](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/docs/meta.md#L48-L61)).

| # | Target | What is written | Tool / step | Source |
| --- | --- | --- | --- | --- |
| 1 | nothing (unlock) | U-Boot `amlmmc key` | flashthing `bulkcmd` | [B: mainline-flashthing.bbclass#L88](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L88) |
| 2 | eMMC `boot0` hardware partition | `superbird-boot.bin` | `writeBootPartition hwpart=1` | [B: mainline-flashthing.bbclass#L89](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L89) |
| 3 | eMMC `boot1` hardware partition | `superbird-boot.bin` | `writeBootPartition hwpart=2` | [B: mainline-flashthing.bbclass#L90](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L90) |
| 4 | eMMC user area, from LBA 0, whole span erased first | `superbird.wic`: GPT + `env` + `boot_a` + `root_a` + `boot_b` + `root_b` | `writeUserArea lba=0 sparse=true` | [B: mainline-flashthing.bbclass#L91](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L91), erase at [F: lib/src/aml.rs#L1056-L1095](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1056-L1095) |
| 5 | `bandaid` partition (LBA read out of the built image's GPT) | `bandaid.ext4` | `writeUserArea lba=<bandaid start>` | [B: mainline-flashthing.bbclass#L68-L73](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L68-L73) and [#L93-L95](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L93-L95) |

The manifest has no reboot step; the last step is the bandaid write.

`MAINLINE_FLASHTHING_WITH_BANDAID = "1"` is what adds step 5 for Nocturne
([N: image/meta-nocturne/recipes-core/images/nocturne-image-base.inc#L6-L7](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/recipes-core/images/nocturne-image-base.inc#L6-L7)).
The `data` partition is not in the image; the kickstart says "data is carved at first boot"
([N: image/meta-nocturne/files/wic/nocturne-mainline.wks.in#L1](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/files/wic/nocturne-mainline.wks.in#L1)).

Raw write by offset, and what it lands on. Step 4 is not a write to named partitions. It
erases the whole span of the image (rounded to erase groups) and then writes it from LBA 0
([F: lib/src/aml.rs#L1078-L1095](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1078-L1095)).
The image geometry is about 1361 MiB (1 MiB at the start, then 8 + 64 + 516 + 64 + 516 + 192
MiB of partitions, plus alignment), so the erased and rewritten span reaches to roughly
LBA 2.79M. flashthing's own table of the stock Amlogic layout, in the same LBAs
([F: lib/src/partitions.rs#L21-L111](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L21-L111)),
puts the stock `bootloader` partition at LBA 0 and the stock `env` partition at LBA 237568
(116 MiB). So on a stock device, step 4 erases and rewrites the stock `bootloader` and `env`
partitions, `reserved`, `cache`, both FIP copies, `logo`, both `dtbo` copies, both `vbmeta`
copies, `boot_a`, `boot_b`, `system_a`, `system_b`, `misc`, and the start of `settings`. It
stops before the stock `data` partition, which starts at LBA 3256496 (1590 MiB). This
paragraph is arithmetic on two tables, not a sentence copied from code; see "Not verified".

Stock layout offsets used above, first LBA of each, from the same file:
`bootloader` 0, `reserved` 73728, `cache` 221184, `env` 237568, `fip_a` 270336,
`fip_b` 294912, `logo` 319488, `dtbo_a` 352256, `dtbo_b` 376832, `vbmeta_a` 401408,
`vbmeta_b` 419840, `boot_a` 438272, `boot_b` 487424, `system_a` 536576, `system_b` 1609816,
`misc` 2683056, `settings` 2715824, `data` 3256496.

Other write paths in the same code, none of which is a standard Nocturne install:

| Path | What it writes | Source |
| --- | --- | --- |
| `restorePartition` with `name: "bootloader"` (burn mode) | a size exception for this one name, then `amlmmc write` at that partition's offset | [F: lib/src/aml.rs#L1218-L1290](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1218-L1290) |
| `flashthing-cli --fastboot`, `writeBootPartition` | the boot image into the named boot hardware partition | [F: lib/src/fastboot/flash.rs#L471-L475](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/fastboot/flash.rs#L471-L475) |
| `flashthing-cli --fastboot`, `restorePartition` with `name: "bootloader"` | raw write at user-area LBA 0, then `write_boot_hwpart(1)` and `write_boot_hwpart(2)` | [F: lib/src/fastboot/flash.rs#L477-L488](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/fastboot/flash.rs#L477-L488) |
| `flashthing-cli --fastboot`, named partitions | looks the partition up in the stock table and writes at its offset | [F: lib/src/fastboot/flash.rs#L495-L513](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/fastboot/flash.rs#L495-L513) |
| `flashthing-cli --stock` | bundled restore manifest: 13 `restorePartition` steps including `env` and `bootloader`, then `writeEnv`, then `saveenv` | [F: lib/resources/stock-meta.json#L13-L147](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/resources/stock-meta.json#L13-L147) |
| `flashthing-cli --unbrick` (burn mode) | `unbrick()` (line 1410) hands the bundled image to `unbrick_from()` (line 1384), which calls `write_large_memory_to_disk(0, ...)` at line 1388: a write at user-area LBA 0, staged through RAM (`mmc dev 1` at line 410, `amlmmc key` at line 411, `mmc write` at line 437). No boot hardware partition write in this path | [F: lib/src/aml.rs#L1384-L1416](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L1384-L1416), writer at [#L394-L440](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/aml.rs#L394-L440) |
| `just flash-fast <partlabel>` | the script reboots the device into U-Boot fastboot and runs `fastboot flash <partlabel>` then `fastboot reboot`. It calls the `fastboot` binary directly. Valid partlabels are listed in the header comment, `env` first | [N: image/scripts/nocturne-flash-fast#L1-L6](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/scripts/nocturne-flash-fast#L1-L6) and [#L79-L83](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/scripts/nocturne-flash-fast#L79-L83), target at [N: image/Justfile#L394-L395](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/Justfile#L394-L395) |

### Terbium

`addidotlol/terbium` runs in the browser over WebUSB. It takes the steps from the `meta.json`
inside the download, as above, then picks one of two runners. `settings.useBurnMode` defaults to
false, so a fresh browser takes the fastboot runner
([T: src/lib/settings.svelte.ts#L21](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/settings.svelte.ts#L21),
[T: src/lib/flasher/state.svelte.ts#L141](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/state.svelte.ts#L141)). Each runner
then only accepts its own USB ids, burn mode `1b8e:c807` and `1b8e:efec` and fastboot `18d1:fada`,
so the mode the device is in decides the runner as well
([T: src/lib/flasher/state.svelte.ts#L80-L83](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/state.svelte.ts#L80-L83),
[T: src/lib/fastboot/client.ts#L3-L4](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/fastboot/client.ts#L3-L4),
[#L31-L32](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/fastboot/client.ts#L31-L32)).

| Step | Burn-mode runner ([T: burn-mode-runner.ts#L23-L85](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L23-L85)) | Fastboot runner ([T: fastboot-runner.ts#L59-L178](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L59-L178)) |
| --- | --- | --- |
| `writeBootPartition` | hands `hwpart` to `bird.writeBootPartition` ([#L63-L68](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L63-L68)) | rejects any `hwpart` but 1 and 2, rebuilds the payload as a 4 MiB boot image and trims it to the 2 MiB hardware partition, throwing if anything past 2 MiB is non-zero, then flashes `mmc0boot0` or `mmc0boot1` and puts the device back on `mmc dev 0 0` ([#L80-L84](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L80-L84), [#L295-L319](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L295-L319)) |
| `writeUserArea` | hands `lba` to `bird.writeUserArea` ([#L69-L73](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L69-L73)) | chunks the stream, points a raw target at each chunk's LBA and flashes it, erasing whole erase groups first when the step is sparse. Nocturne's image at LBA 0 is far over 4 MiB, so it goes through unmodified ([#L68-L78](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L68-L78), [#L199-L204](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L199-L204), [#L349-L394](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L349-L394)) |
| `writeEnv` | `bird.writeEnv(text)`, no options ([#L74-L75](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L74-L75)) | imports the env and runs `saveenv`; if the bootloader reports no env partition it falls back to flashing an env image at the stock `env` offset, so both sub-paths write env ([#L116-L128](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L116-L128), [#L419-L446](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L419-L446)) |
| `restorePartition` with `bootloader` | no `bootloader` case in the file: the name goes to `bird.restorePartition` ([#L54-L62](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L54-L62)) | has one: the image goes to user-area LBA 0 and then into both boot hardware partitions ([#L86-L92](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L86-L92), [#L285-L293](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L285-L293)). Other names flash by GPT label, or at the stock offset when the name is in the stock table ([#L94-L113](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L94-L113)) |
| every other step | `bulkcmd`, `run`, `writeSimpleMemory`, `writeLargeMemory`, `writeAMLCData`, `bl2Boot`, `log`, `wait`; anything else throws ([#L24-L84](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L24-L84)) | `log`, `wait`, the four writes, `bulkcmd`, `bulkcmdStat`, `identify`, `validatePartitionSize`; `bl2Boot`, `run` and the memory writes are skipped as done by the bootloader, and `readSimpleMemory` and `readLargeMemory` throw ([#L163-L174](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L163-L174)) |

A Nocturne manifest through Terbium therefore writes what the table at the head of this section
lists — `boot0`, `boot1`, the user area from LBA 0, and the bandaid area — because that manifest
uses only `bulkcmd`, `writeBootPartition` and `writeUserArea`. Neither `writeEnv` nor
`restorePartition` appears in it, so the env and `bootloader` handling above is reached only by a
manifest that adds those steps, or by the built-in stock package below. The `env` partition is
still rewritten, because it is inside the image written at LBA 0. Two differences on the
fastboot path: `amlmmc key` never reaches the device, because commands matching `amlmmc key`,
`amlmmc part` and `aml mmc` are dropped and the rest of `amlmmc` is rewritten to `mmc`
([#L29-L30](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L29-L30),
[#L130-L144](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L130-L144),
[#L448-L454](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L448-L454)); and the sparse write at LBA 0
erases the whole erase groups it spans before writing
([#L349-L394](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L349-L394)). Whether `superbird-boot.bin`
clears that 2 MiB test was not checked, the blob was not opened.

Its built-in package goes the way `--restore_device` goes. `static/manifests/default.json` is the
index of it: project `car-thing-stock`, name "Factory Reset to Spotify", description "Restore the
original Spotify firmware and undo any custom install."
([T: static/manifests/default.json#L5-L8](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/static/manifests/default.json#L5-L8)),
and release `8.2.5`, whose changelog reads "Restores the stock bootloader, partition table and
every stock partition, returning the device to how it left the factory. This can also act as an
unbrick script, as it restores the original partition table."
([#L31-L36](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/static/manifests/default.json#L31-L36)). No backup step appears in the
files read: neither runner has a read or backup step type, and both throw on one
([T: src/lib/flasher/burn-mode-runner.ts#L83-L84](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L83-L84),
[T: src/lib/flasher/fastboot-runner.ts#L172-L174](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L172-L174)).

That fastboot path is a conflict with rule 3 in `AGENTS.md` as written. On the default setting that
button runs `fastboot flash` against the Car Thing, and for a `bootloader` restore it runs
`fastboot flash mmc0boot0` and `mmc0boot1`
([#L267-L319](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L267-L319),
[#L374-L394](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/fastboot-runner.ts#L374-L394)). Rule 3 says never run any
`fastboot` command. This doc does not change the rule; it records that the button and the rule
disagree.

### The Debian kiosk route

Our own setup doc has the same problem ([docs/setup-device.md#L7-L8](../setup-device.md#L7-L8)).
The kiosk README's flashing procedure is: hold 1 and 4 while plugging in for burn mode, then
`python3 superbird_tool.py --restore_device <image folder>`
([D: README.md#L96-L106](https://github.com/bishopdynamics/superbird-debian-kiosk/blob/9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f/README.md#L96-L106)). Ticket #2 is that procedure. What
`--restore_device` writes, in order
([S: superbird_tool.py#L360-L408](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L360-L408)):

1. `env.txt` is sent to the device and `env save` is run. Env goes first, before any partition
   ([#L379-L380](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L379-L380)).
2. Every file the two tables near the top of the tool name, in table order: `fip_a` and `fip_b`,
   both copies of the Amlogic bootloader, then `logo`, `dtbo_a`, `dtbo_b`, `vbmeta_a`, `vbmeta_b`,
   `boot_a`, `boot_b` and `misc` ([#L37-L48](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L37-L48)), then `system_a` and
   `system_b` ([#L49-L52](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L49-L52)). Each goes through `restore_partition`
   by name ([#L382-L383](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L382-L383)).
3. `data` and `settings`, if the folder carries them. If it does not, it runs `setenv firstboot 1`
   or `0` followed by `saveenv` instead: a second env write
   ([#L385-L400](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L385-L400)).
4. `bootloader.dump` last, at user-area LBA 0, inside a `try` whose failure only prints "Flashing
   bootloader failed. If you encounter any issues, try flashing again."
   ([#L402-L406](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L402-L406)). A folder with no `bootloader.dump` still
   passes the check at the start of the command, which requires only the files of those two tables
   and `env.txt` ([#L366-L377](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L366-L377)), so that last step fails with a
   message and the command carries on. Whether the kiosk release ships a `bootloader.dump` was not
   checked, because the archive was not downloaded.

The comment over those tables says it in one line: "Bootloader, env, data, settings are
special-cased in the handlers below" ([#L34](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L34)). So the route ticket #2
plans also writes env, and also attempts the `bootloader` partition, and it conflicts with rule 2
in `AGENTS.md` as written in the same way the Nocturne path does. That the kiosk image boots
afterwards is not evidence that rule 2 is safe to drop, and not evidence that it is not: whether
the kiosk boots because of the env and `bootloader` it wrote, or would boot on a stock env without
them, is not established here. (guess)

## 3. The partition layout Nocturne's image expects

GPT, from the kickstart the image selects (`WKS_FILE` at
[N: image/meta-nocturne/recipes-core/images/nocturne-image-base.inc#L29](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/recipes-core/images/nocturne-image-base.inc#L29),
file [N: image/meta-nocturne/files/wic/nocturne-mainline.wks.in#L5-L12](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/files/wic/nocturne-mainline.wks.in#L5-L12)):

| Order | Partition | Filesystem | Source line | Contents |
| --- | --- | --- | --- | --- |
| 1 | `env` | vfat | wks line 5 | `superbird-uenv.vfat` (rawcopy) |
| 2 | `boot_a` | vfat | wks line 6 | extlinux config and kernels (`bootimg-partition`) |
| 3 | `root_a` | `${SUPERBIRD_WKS_ROOTFS_FSTYPE}` | wks line 7 | rootfs slot A |
| 4 | `boot_b` | vfat | wks line 8 | inactive kernel slot |
| 5 | `root_b` | same as `root_a` | wks line 9 | inactive rootfs slot |
| 6 | `bandaid` | ext4 | wks line 10 | rescue and overlay packages |
| - | GPT | - | wks line 12 (`bootloader --ptable gpt`) | partition table only, no bootloader installed by wic |

Sizes come from the board layer, in MiB: env 8, boot 64, root 516, bandaid 192
([B: meta-superbird/conf/distro/superbird.conf#L46-L50](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/conf/distro/superbird.conf#L46-L50)).
They are soft `?=` defaults, so an image can change the geometry. `data` is not in the
image at all (wks line 1). The bandaid write offset is not fixed either: the build runs
`sfdisk --json` over the finished `.wic` and takes that partition's start sector
([B: mainline-flashthing.bbclass#L59-L63](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L59-L63)
and [#L68-L73](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L68-L73)).

This is a GPT layout. An untouched stock device uses an Amlogic MPT table instead, read on
the device with `amlmmc part`
([F: lib/resources/stock-meta.json#L7-L11](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/resources/stock-meta.json#L7-L11)),
with the offsets listed in section 2.

## 4. Licences for anything #25 would reuse

Anything copied from Nocturne goes under our `image/`, which is GPL-3.0. flashthing is MIT,
so it need not live under `image/`; we would not copy it anyway, only run `flashthing-cli`.

| Path upstream | Licence | Where that licence comes from |
| --- | --- | --- |
| `usenocturne/nocturne` : `image/kas/*.yml`, `image/Justfile`, `image/scripts/*` | GPL-3.0 | folder licence file [N: image/LICENSE](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/LICENSE) and [N: image/README.md#L181-L183](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/README.md#L181-L183) |
| `usenocturne/nocturne` : `image/meta-nocturne/**` (distro conf, image recipes, `.wks.in`) | upstream says MIT for the layer, and the layer ships an MIT file, but the same files sit inside `image/`, whose licence file says GPL-3.0. Treat anything we take as GPL-3.0 | [N: image/meta-nocturne/README.md#L88-L90](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/README.md#L88-L90), [N: image/meta-nocturne/COPYING.MIT](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/COPYING.MIT), [N: image/LICENSE](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/LICENSE) |
| `usenocturne/nocturne` : whole repo | GPL-3.0 claimed in the README; **no licence file at the repo root** | [N: README.md#L206-L208](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/README.md#L206-L208). Listing the tree at this commit, the licence blobs are `image/LICENSE`, `image/meta-nocturne/COPYING.MIT`, `packages/ui/LICENSE` and vendored third-party files |
| `JoeyEamigh/yocto-superbird` : `meta-superbird/**` (classes, distro conf, wks, recipes) | **no licence file for the layer**; README says MIT | [B: README.md#L139-L142](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/README.md#L139-L142). The only licence blob in the whole tree at this commit is a vendored `meta-bridgething/recipes-devtools/bun-native/files/LICENSE.md` |
| `JoeyEamigh/yocto-superbird` : `meta-superbird/recipes-bsp/superbird-stock-firmware/files/*.dump` (4 MiB each, vendored in git) | `CLOSED` | [B: meta-superbird/recipes-bsp/superbird-stock-firmware/superbird-stock-firmware.bb#L1-L9](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-stock-firmware/superbird-stock-firmware.bb#L1-L9) |
| `JoeyEamigh/flashthing` : `lib/`, `cli/`, `docs/` | MIT | [F: LICENSE](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/LICENSE) |
| `ThingLabsOSS/superbird-fip-tools` (fetched by the build; the repo also carries `stock.bootloader.bin` and `keys/aml-user-key.sig`) | recipe declares MIT for the tool | [B: meta-superbird/recipes-bsp/superbird-fip-tools/superbird-fip-tools-native_git.bb#L3-L7](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-fip-tools/superbird-fip-tools-native_git.bb#L3-L7), install of the blob at [#L36-L38](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-fip-tools/superbird-fip-tools-native_git.bb#L36-L38) |
| `ThingLabsOSS/superbird-uboot` (fetched, not copied) | not checked | [B: meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L10](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L10) |
| `addidotlol/terbium` : whole repo | **no licence file**, so do not copy its code. Cite it | Listing the tree at this commit with a case-insensitive name search finds no `LICENSE`, `LICENSE.md`, `COPYING` or similar ([T: tree at `419da73`](https://github.com/addidotlol/terbium/tree/419da73c8f6f9103e52fa64bf64db7408522c183)). Its own manifest index carries `"license": null` ([T: static/manifests/default.json#L11](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/static/manifests/default.json#L11)) |

One licence fact that matters for #25. `superbird-boot.bin`, the file
written to `boot0` and `boot1`, is **not** blob-free. The build signs mainline U-Boot into
a FIP and then combines it with a stock Amlogic bootloader image:
`fip-tool sign ... && fip-tool flash ours --stock-bootloader .../stock.bootloader.bin
--signed-fip ...`
([B: meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L20-L31](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-uboot/superbird-uboot_git.bb#L20-L31)).
So "mainline U-Boot" means mainline as BL33; the first stages are still vendor firmware,
and the board layer also keeps the stock `bootloader.dump` and `fip_a/b.dump` under
`LICENSE = "CLOSED"`. Do not commit any of those into this repo.

Practical rule: copy Nocturne files only under `image/` and keep them GPL-3.0. Do not copy
files out of `meta-superbird`, because that repo has no licence file, so nothing grants us
the copy; reference it the way Nocturne does, as an external layer pinned by commit
([N: image/kas/nocturne.yml#L32-L38](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/kas/nocturne.yml#L32-L38)).

## 5. Recommendation for #25

What fits today, with every `AGENTS.md` brick-safety rule kept:

1. Documentation only, as the ticket says. No image build is needed to finish #29 or to
   write the #25 note. Flashing stays a human action (`AGENTS.md`: "Flashing is done by a
   human, never by a coding agent").
2. Our docs name `flashthing-cli` as the tool and never script or automate it. Nothing in
   this repo should reach USB.
3. Any procedure we write starts with rule 1: full dump before the first flash, kept out of
   the repo.
4. If we build an image later, inherit rather than copy: pin `JoeyEamigh/yocto-superbird` by
   commit in our own `kas` file, exactly as Nocturne pins it, and keep our own files under
   `image/` at GPL-3.0. Ask upstream to add a licence file to `yocto-superbird` instead of
   lifting its files.
5. Never commit `bootloader.dump`, `fip_a.dump`, `fip_b.dump`, `stock.bootloader.bin` or
   `aml-user-key.sig`. Rule 1 also says our own dumps stay out of the repo.
6. Never use `fastboot`, `--fastboot` or `just flash-fast` (rule 3). `flashthing-cli --fastboot`
   looks named partitions up in the stock table and writes at their offsets
   ([F: lib/src/fastboot/flash.rs#L495-L513](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/fastboot/flash.rs#L495-L513));
   `just flash-fast` writes by partition label through the `fastboot` binary, with no offset
   arithmetic, and its list of valid labels names `env` first
   ([N: image/scripts/nocturne-flash-fast#L1-L6](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/scripts/nocturne-flash-fast#L1-L6),
   [#L79-L83](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/scripts/nocturne-flash-fast#L79-L83)).
7. Do not use `--stock` or `--unbrick` in anything we write up, and note in the doc that
   they exist as the owner's recovery route. They are the paths that rewrite the whole stock
   layout.
8. Keep rule 4 real: record the exact `kas` commit, the image version and the dump location
   so a known-good image is always available.

The blocker, and it is a single sentence of `AGENTS.md`: rule 2 says "Never write the
bootloader or env partitions. Flash only boot, system and data, only with superbird-tool or
flashthing." Nocturne's build does not have a mode that obeys that. The two
`writeBootPartition` steps are emitted unconditionally by the class Nocturne inherits, and
the env partition is inside the image written at LBA 0
([B: mainline-flashthing.bbclass#L87-L91](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L87-L91)).
The exact rule needing an owner decision is **brick-safety rule 2 in `AGENTS.md`**. Two
routes, not chosen here:

- Route A, rule 2 unchanged: do not adopt Nocturne's mainline image. Stay on the stock boot
  chain and write only boot, system and data. It is **not** what the Debian kiosk route does
  today: `--restore_device`, the command our setup doc names, also writes env, both FIP copies,
  `logo`, `dtbo_a/b`, `vbmeta_a/b`, `misc`, and `settings` when the folder carries it, and then
  the `bootloader` partition, so rule 2 as written rules that command out too. See "The Debian
  kiosk route" in section 2. Keeping rule 2 means restoring one partition at a time by name, and
  `superbird-tool` has that: `--restore_partition PARTITION_NAME INPUT_FILE`
  ([S: superbird_tool.py#L538](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L538), handler
  [#L336-L339](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L336-L339)) — `boot_a`, `system_a` and `data`, with no
  `env save`, no FIP copies and no `bootloader` write. The kiosk README does not use it; it names
  only `--restore_device` ([D: README.md#L105](https://github.com/bishopdynamics/superbird-debian-kiosk/blob/9b728e46ee79c0b4cb1614bfb3dfa9e89fb8a82f/README.md#L105)), and nothing in Nocturne or
  the pinned board layer produces such a procedure, so it is ours to write and unproven. Cost: we
  keep carrying a boot chain we do not control, and vendor firmware stays either way, because
  `superbird-boot.bin` also contains it (section 4).
- Route B, rule 2 relaxed: accept that the first flash writes `boot0`, `boot1` and `env`,
  and lean on rule 1's full dump plus `flashthing-cli --stock` to get back. If the owner
  chooses this, rule 2 needs an explicit wording change. This ticket does not change
  `AGENTS.md`.

A third fact worth having in that decision: later updates are a different matter from the
first flash. The image carries A/B slots (`boot_b` and `root_b` in the kickstart), and the
image docs list full and delta `.swu` OTA payloads
([N: image/README.md#L34-L35](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/README.md#L34-L35))
and say "Full SWUs stream zstd-compressed boot and rootfs members directly into the inactive
slot"
([N: image/README.md#L94](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/README.md#L94)).
So after the first flash, day-to-day writes look like `boot_a/b`, `root_a/b` and `bandaid`.
I did not audit the update manifest generator or the device-side updater, so I make no claim
here about whether an update can touch `boot0`/`boot1`; see below.

## 6. Not verified

- What `libsuperbird` puts on the wire. Terbium's burn-mode runner forwards its steps to that
  package (`bird.writeBootPartition`, `bird.writeUserArea`, `bird.restorePartition`,
  `bird.writeEnv`), and the `STOCK_META` fallback and the stock partition table its fastboot
  runner reuses come from it too
  ([T: src/lib/flasher/burn-mode-runner.ts#L54-L76](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/burn-mode-runner.ts#L54-L76),
  [T: src/lib/flasher/archive.ts#L3](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/archive.ts#L3),
  [#L136-L143](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/src/lib/flasher/archive.ts#L136-L143),
  [T: package.json#L53](https://github.com/addidotlol/terbium/blob/419da73c8f6f9103e52fa64bf64db7408522c183/package.json#L53)). It is an npm dependency (`libsuperbird@^0.3.2`),
  not vendored in the repo, so its burn-mode commands, and the units of the stock offsets the
  fastboot runner reuses, were not read here.
- The overlap paragraph in section 2. It is my arithmetic: image geometry from the kickstart
  and the MiB defaults, stock offsets from `lib/src/partitions.rs`. I did not measure a real
  `.wic` (images were not downloaded), and GPT and alignment padding make the exact end
  uncertain. (guess)
- Where the Amlogic BootROM actually reads BL33 from, the `boot0`/`boot1` hardware partitions
  or the stock `bootloader` area at user-area LBA 0. Both are written by the Nocturne path,
  so the two answers do not depend on this. (guess)
- `lib/src/partitions.rs` documents its `offset` field as "Offset in bytes"
  ([F: lib/src/partitions.rs#L10-L11](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/partitions.rs#L10-L11))
  while the fastboot path passes that value where a start LBA is expected
  ([F: lib/src/fastboot/flash.rs#L505-L513](https://github.com/JoeyEamigh/flashthing/blob/80146130826532482d703d8f351fb2aede0bf54a/lib/src/fastboot/flash.rs#L505-L513)).
  I read those numbers as LBAs. Unconfirmed upstream behaviour.
- What an OTA writes. `just flash` is a full flash. The `.swu` payloads are described in the
  docs (section 5), but I did not read the code that builds them or the code on the device
  that applies them.
- Whether a bad `boot0`/`boot1` write is recoverable without opening the device. burn-mode
  `--unbrick` writes only the user area, and `unbrick.bin` is a binary I did not open.
- The contents of the current release artifact `nocturne_image_v4.1.10.zip`. I read the
  asset name through the API only; the file was not downloaded. Whether it wraps the
  `*-flashthing.zip` files is inferred from the docs. (guess)
- Neither top-level licence claim rests on a licence file for the whole repo, which is what
  section 4 says of both, and neither was confirmed with upstream. `usenocturne/nocturne` has
  `image/LICENSE` and `image/meta-nocturne/COPYING.MIT` and nothing at its root;
  `JoeyEamigh/yocto-superbird` has one vendored third-party file,
  `meta-bridgething/recipes-devtools/bun-native/files/LICENSE.md`, and nothing for
  `meta-superbird`; `addidotlol/terbium` has no licence file at all.
- `SUPERBIRD_*_PART_SIZE` are `?=` defaults; I checked `superbird.conf` and
  `image/meta-nocturne/conf/distro/nocturne.conf` for overrides and found none there. Other
  config layers were not checked.
- Whether the Debian kiosk release ships a `bootloader.dump` in its image folder. That decides
  whether the last step of `--restore_device` writes the `bootloader` partition or just prints
  its failure message ([S: superbird_tool.py#L402-L406](https://github.com/ThingLabsOSS/superbird-tool/blob/da05fb49f7ebb2d0aebff128d3e197fd087d1709/superbird_tool.py#L402-L406)). The
  archive was not downloaded.
- Nothing was executed, built, opened or flashed. There is no hardware evidence in this doc.
