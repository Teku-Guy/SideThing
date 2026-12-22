# Side Thing image

Our Yocto image for the Car Thing. This folder is GPL-3.0 (see [LICENSE](LICENSE)); the
rest of the repo is MIT.

- `kas/sidething.yml` builds the images. It pulls the board support layer `meta-superbird`
  from [yocto-superbird](https://github.com/JoeyEamigh/yocto-superbird), pinned to the same
  commit Nocturne pins, and adds our layer.
- `kas/lowmem.yml` limits the build to 4 BitBake tasks with 4 compile jobs each, so the PC
  keeps RAM for other work.
- `kas/from-source.yml` turns off the upstream binary caches (see below).
- `meta-sidething/` is our layer: the `sidething` distro, the images, the placeholder page
  and the state directory. Its own [README](meta-sidething/README.md) lists every file.

yocto-superbird is referenced by URL and commit, never copied: we inherit the board layer's
classes and install its packages. The `includes` and `repos` blocks of `kas/sidething.yml`
follow Nocturne's
[`image/kas/nocturne.yml`](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/kas/nocturne.yml)
(GPL-3.0, like this folder). The license of each upstream part:
[flash-licences.md](../docs/research/flash-licences.md).

Links marked `B:` below point into yocto-superbird at the pinned commit
(`https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/`).

## What the images are

Both boot the mainline kernel into Weston (Wayland) and a fullscreen Chromium kiosk that
opens a placeholder page stored on the device: "Side Thing", a running clock and a touch
counter, with a mark in each corner of the 800x480 panel. `device-core` and the real UI
replace the page with #28.

| Image | Adds |
| --- | --- |
| `sidething-image` | nothing: this is the one that becomes the release image |
| `sidething-dev-image` | `rsync`, `evtest`, `htop`, `strace`, `iproute2`; states the SSH root login itself |

What both carry: the board runtime (USB gadget with a CDC-NCM network function and an ADB
function; Windows 10 and 11 should drive NCM without an extra driver (guess); first-boot data partition; A/B slots), Mesa, Weston in
kiosk mode, the board layer's Chromium build (`cast_shell`) and its `chromium-kiosk`
launcher. The root filesystem is ext4, mounted read-only; everything writable is under
`/var`.

**Both are bring-up images today: `root` has no password and SSH accepts it.** The board
layer's kas file adds that to every image through `EXTRA_IMAGE_FEATURES`
([B: kas/base.yml#L85](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/kas/base.yml#L85)),
so `sidething-image` has it too. The only network is the USB link to the PC, but don't put
either image on a device you lend out. **#26 must lock `sidething-image` down before a
release** (override `EXTRA_IMAGE_FEATURES`, keys instead of an empty password, or no SSH at
all) and leave the open login to the dev image.

SSH is not the only door. The board layer's USB gadget also carries ADB, switched on by
`/etc/usb-debugging-enabled`, and that is a root shell with no password too; the serial
console logs in as root by itself. One trap for the lock-down: the gadget is bound to the
USB controller by a step of the ADB service
([B: adbd-superbird.conf](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-usb-gadget/superbird-usb-gadget/adbd-superbird.conf)),
so turning ADB off without replacing that step also takes away the USB network and SSH.
The only way back in would then be USB recovery mode and a full flash.

Chromium's DevTools port listens on the device's loopback only. To inspect the page from
the PC, forward it over SSH: `ssh -L 9223:127.0.0.1:9223 root@sidething.local`, then open
`chrome://inspect`. (guess)

## Writable data: what survives which flash

`device-core` will keep its config and the pairing token in **`/var/lib/sidething`**
(mode 0700, root). `sidething-state-dirs` creates it at boot through `systemd-tmpfiles`,
so it also comes back empty after a wipe. (guess) The board layer mounts `/var` with
`nofail`, so on a slow first boot `systemd-tmpfiles` may run before the mount and the
directory may be missing until the next boot; `device-core`'s unit should own the directory
with `StateDirectory=` and `RequiresMountsFor=/var` (#28).

`/var` is the `data` partition. How the board layer makes it:

- The flashed disk image has six partitions and no `data`: `env`, `boot_a`, `root_a`,
  `boot_b`, `root_b`, `bandaid`
  ([B: superbird-mainline.wks.in#L1-L10](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/files/wic/superbird-mainline.wks.in#L1-L10)).
- At boot, `superbird-provision` leaves the table alone if a `data` partition exists
  ([B: superbird-provision.sh#L14-L16](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-provision/files/superbird-provision.sh#L14-L16)).
  Otherwise it adds one over all the free space after `bandaid`
  ([#L31-L32](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-provision/files/superbird-provision.sh#L31-L32)).
- `fstab` mounts it at `/var` with `x-systemd.makefs`, which formats it as ext4 only when
  it holds no filesystem
  ([B: fstab#L1](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/base-files/base-files/fstab#L1)).

Also on it: SSH host keys in `/var/lib/ssh`
([B: openssh_%.bbappend#L1-L10](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-connectivity/openssh/openssh_%25.bbappend#L1-L10)),
Chromium's profile in `/var/lib/chromium-kiosk`
([B: chromium-kiosk.service#L14-L20](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-graphics/chromium-kiosk/files/chromium-kiosk.service#L14-L20)),
and the journal.

| What you do | `/var/lib/sidething` | Why |
| --- | --- | --- |
| Reboot, power loss | kept | it is a normal ext4 partition |
| Flash `…-flashthing-env-only.zip` (we don't use it, see Output) | kept (guess) | writes only the `env` partition ([B: mainline-flashthing.bbclass#L125-L134](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L125-L134)) |
| Flash the full `…-flashthing.zip` | **wiped** (guess) | see below |
| Factory reset (`factory_reset=1` in the U-Boot env) | **wiped** | the board layer erases the filesystem signature on `data` at the next boot ([B: superbird-factory-reset.sh#L7-L19](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-factory-reset/files/superbird-factory-reset.sh#L7-L19)) |
| Going back to stock or the Debian kiosk | gone | those layouts put other partitions there |

Why the full zip wipes it. Its last step writes the whole disk image from block 0
([B: mainline-flashthing.bbclass#L87-L92](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L87-L92)).
That replaces the partition table with one that has no `data`, so the next boot makes
`data` again, in the same place. The old files would still be found there, except that the
disk image is 34 blocks longer than its last partition: it ends with the backup copy of the
partition table, at blocks 2793472 to 2793505. `bandaid` ends at block 2793471, so those 34
blocks are the first 34 blocks of `data`, where ext4 keeps its superblock. We checked this
on the build PC with the built image: an ext4 filesystem is no longer recognised after those
34 blocks are copied over its start, so `x-systemd.makefs` formats the partition. Not
checked on a device. (guess)

So today **no full flash keeps `/var/lib/sidething`**: before a full flash of a paired device,
copy it off first. An update path that keeps `data` is still to do for #26. The board layer
has an A/B updater (`superbird-ota` on top of SWUpdate) that writes only the inactive
slot from the running system (guess, from its README, not read line by line). Our images
install SWUpdate but not `superbird-ota`, its config accepts unsigned updates, and we build
no standalone root image for it yet, so this is real work for #26. It is still the route to look at first, because it writes nothing
over USB and leaves one bootable slot. A flashthing zip that writes only the system
partitions at fixed block numbers was tried and dropped in review: on a device with any other
partition layout it would land on the wrong partitions.

`bandaid` (192 MiB, mounted at `/var/lib/bandaid`) is the board layer's place for app files
that can be updated without a new root filesystem. We don't use it yet. The full zip
overwrites it with an empty filesystem.

## Build (Windows 11 with WSL2)

Needs WSL2 with Ubuntu 24.04, `podman` (or Docker), and `kas`. The build runs inside the
kas container, so no other Yocto host packages are needed.

1. One-time setup, inside Ubuntu:

   ```bash
   sudo apt-get install -y podman
   pip3 install --user --break-system-packages kas==5.1
   ```

   `kas` and `kas-container` land in `~/.local/bin`.

2. Clone the repo **inside the WSL filesystem** (for example `~/src`), not under `/mnt/c`.
   BitBake needs a case-sensitive filesystem with working file locks, and builds on
   `/mnt/c` are slow or fail.

   ```bash
   mkdir -p ~/src && cd ~/src
   git clone https://github.com/Teku-Guy/SideThing.git
   cd SideThing/image
   ```

3. Build both images, from the `image/` folder (the kas files resolve `sources/` and our
   layer against the folder you run kas in):

   ```bash
   KAS_CONTAINER_ENGINE=podman ~/.local/bin/kas-container build kas/sidething.yml:kas/lowmem.yml
   ```

   Leave out `:kas/lowmem.yml` on a machine with RAM to spare. To build one image, add
   `--target sidething-image`.

### Where things go

Everything stays under `image/`, all of it git-ignored:

| Path | What |
| --- | --- |
| `sources/` | the pinned layers kas clones |
| `build/downloads/` | source tarballs and git mirrors |
| `build/sstate-cache/` | the shared-state cache; keep it, it makes rebuilds fast |
| `ccache/` | compiler cache |
| `build/tmp/` | work dirs; safe to delete between builds |
| `build/tmp/deploy/images/superbird/` | the output |

### Shared state, and why Chromium is not compiled

The board layer's config downloads prebuilt shared state from the yocto-superbird
project's public mirror and the Yocto Project's mirror, and uses its hash-equivalence
server. Chromium comes from there as a finished package, which is what keeps the build to
minutes instead of many hours. That means trusting binaries built by that project, the same
trust as flashing Nocturne. To build everything from source instead, add
`:kas/from-source.yml` to the build command. It replaces the board layer's
`cache-bridgething` and `hashequiv` blocks by name; a block with another name would leave
the upstream settings in the config next to ours, and the upstream ones could win. Plan for
a day and 100 GB free. Not run yet. (guess)

Our distro keeps every `superbird.conf` setting for that reason. Changing Chromium's build
options, the compiler flags or the pinned commit makes the mirror miss. Check before a long
build:

```bash
KAS_CONTAINER_ENGINE=podman ~/.local/bin/kas-container shell kas/sidething.yml:kas/lowmem.yml \
  -c 'bitbake -n sidething-image sidething-dev-image' | grep 'do_compile)'
```

If `chromium-ozone-wayland` is in that list, stop: it would compile from source.

### Measured

Both images, 2026-12-21, 4 threads, with the first build's cache already in place:

| What | Value |
| --- | --- |
| Build time | 12 min 24 s |
| Tasks | 6,152; 1,024 shared-state objects fetched from the mirror; 11 small recipes compiled (scripts and config, no Chromium) |
| `build/` after | 19 GB (5.4 GB before): `sstate-cache/` 6.4 GB, `tmp/` 12 GB, `downloads/` 0.6 GB |
| `sources/` | 450 MB |
| Disk image (`.wic`) | 1.43 GB each (1,430,275,072 bytes), the same as the first image: the partition sizes are fixed |
| Full zip | `sidething-image` 360 MB, `sidething-dev-image` 363 MB (the image without Chromium was 125 MB) |
| Root filesystem, `sidething-image` (files, by `du`) | 448.6 MiB used of the 516 MiB slot (87%), 67.4 MiB free |
| Root filesystem, `sidething-dev-image` | 452.4 MiB used (88%), 63.6 MiB free |

The biggest parts of the root filesystem are Chromium (176 MB, of which the `cast_shell`
binary is 154 MB), the fonts the kiosk launcher depends on (41 MB), ICU data (32 MB) and
Mesa (21 MB). About 65 MiB is left for `device-core` and the UI. If that gets tight, the
filesystem wic builds still has a journal and 5% reserved blocks (26 MiB)
that a read-only root does not need; Nocturne turns both off with its own partition layout
file. Raising `SUPERBIRD_ROOT_PART_SIZE` also works but changes the partition table, so it
needs a full flash.

A build without the mirror takes far longer and far more space. The WSL disk lives on `C:`
by default and does not shrink by itself when files are deleted; `build/tmp/` can be
deleted between builds.

BitBake prints warnings about `alsa-utils` and two `meta-meson` kernel recipes on every
build. They come from the upstream layers and are harmless.

### Output

In `build/tmp/deploy/images/superbird/`, for each image (`sidething-image`,
`sidething-dev-image`):

- `<image>-superbird-flashthing.zip`: the full image for `flashthing-cli`. It holds
  `superbird-boot.bin` (2 MiB), `superbird.wic` (1.43 GB) and `meta.json`, the list of
  flash steps.
- `<image>-superbird-flashthing-env-only.zip`: rewrites only the `env` partition. The board
  layer makes it; we don't use it. It checks nothing and writes a fixed block range taken
  from this build's partition table, so it is only for a device already running a Side
  Thing image, only with the owner's go (`env` is a rule 2 area), and never for a stock or
  Debian kiosk device.

The file names without a timestamp are links to the newest build.

## Flashing

**Only a person flashes, never a coding agent.** Read the brick-safety rules in
[AGENTS.md](../AGENTS.md) and [docs/setup-device.md](../docs/setup-device.md) first.

The full zip is not like the Debian kiosk. Its `meta.json` has four steps: `amlmmc key`
(writes nothing to storage; it switches off the vendor program's guard on the key area in
RAM, [source](https://github.com/spsgsb/uboot/blob/fd61b37038ab815bf62a62fc1231f3df2ff68334/common/cmd_aml_mmc.c#L1612-L1626),
which is what lets the last step overwrite `reserved`), then `superbird-boot.bin` to `boot0` and to `boot1` (signed mainline U-Boot
behind the stock first stages), then `superbird.wic` to the user area from block 0: a new partition table that replaces
`reserved`, the stock env area, both bootloader copies and every stock partition. Details
and sources: [nocturne-flash.md](../docs/research/nocturne-flash.md). So before the first
flash of this image:

1. Two good full dumps exist, made and compared as AGENTS.md rule 1 says.
2. Raw copies of `reserved`, `boot0` and `boot1` are saved and checked. No tool here does
   that yet, and the normal dump skips them.
3. The way back from this image to the backup is written down. After this image, name-based
   restore commands cannot find partitions, so going back means raw writes.

#25 requires that the device stays recoverable (owner decision, 2026-12-21), not that
these areas stay untouched: no image built on this board layer can leave them alone.
AGENTS.md rule 2 allows these writes only when the owner approves that flash and everything
it overwrites can be put back from checked copies. Steps 2 and 3 above are not done, so
**do not flash these images yet.**

Not verified on hardware yet: that these images boot, that the kiosk shows the page, that
touch reaches it, that SSH answers over USB, the boot time, and the way back. (guess)

Not done yet for #26: `device-core` in the image (waits on #28), the dev sync mode, locking
down the root login, and an update that keeps `data`.
