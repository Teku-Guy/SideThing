# Side Thing image

Our Yocto image for the Car Thing. This folder is GPL-3.0 (see [LICENSE](LICENSE)); the
rest of the repo is MIT.

- `kas/sidething.yml` builds the images. It pulls the board support layer `meta-superbird`
  from [yocto-superbird](https://github.com/JoeyEamigh/yocto-superbird), pinned to the same
  commit Nocturne pins, and adds our layer.
- `kas/lowmem.yml` lowers build parallelism to 4 so the PC keeps RAM for other work.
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

What both carry: the board runtime (USB network gadget over CDC-NCM, which Windows 10 and
11 should drive without an extra driver (guess); first-boot data partition; A/B slots), Mesa, Weston in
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

Chromium's DevTools port listens on the device's loopback only. To inspect the page from
the PC, forward it over SSH: `ssh -L 9223:127.0.0.1:9223 root@sidething.local`, then open
`chrome://inspect`. (guess)

## Writable data: what survives which flash

`device-core` will keep its config and the pairing token in **`/var/lib/sidething`**
(mode 0700, root). `sidething-state-dirs` creates it at boot through `systemd-tmpfiles`,
so it also comes back empty after a wipe.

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
| Flash `…-flashthing-system-only.zip` | kept (guess) | writes only blocks 24576 to 2400255: `boot_a`, `root_a`, `boot_b`, `root_b`. The partition table, `env`, `bandaid` and `data` are not written |
| Flash `…-flashthing-env-only.zip` | kept (guess) | writes only the `env` partition ([B: mainline-flashthing.bbclass#L125-L134](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L125-L134)) |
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

So: **the full zip is for the first flash and for changes to the partition layout; every
later update uses the system-only zip.** Before a full flash of a paired device, copy
`/var/lib/sidething` off it first.

The system-only zip is ours
([sidething-system-flashthing.bbclass](meta-sidething/classes/sidething-system-flashthing.bbclass)).
It also does not write `boot0`/`boot1`. It is only valid on a device that already has this
image's partition table: the write goes to fixed block numbers, and on any other layout
(stock, Debian kiosk, an image built with other partition sizes) it lands on the wrong
partitions. It has not been flashed yet. (guess)

`bandaid` (192 MiB, mounted at `/var/lib/bandaid`) is the board layer's place for app files
that can be updated without a new root filesystem. We don't use it yet. The full zip
overwrites it with an empty filesystem; the system-only zip leaves it.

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
| System-only zip | 359 MB and 361 MB; `system.img` inside is 1.22 GB |
| Root filesystem, `sidething-image` | 448.6 MiB used of the 516 MiB slot (87%), 67.4 MiB free |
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
  flash steps. First flash only.
- `<image>-superbird-flashthing-system-only.zip`: `system.img` (both boot and both root
  slots) and a one-step `meta.json`. For every later update; keeps `data`.
- `<image>-superbird-flashthing-env-only.zip`: rewrites only the `env` partition.

The file names without a timestamp are links to the newest build.

## Flashing

**Only a person flashes, never a coding agent.** Read the brick-safety rules in
[AGENTS.md](../AGENTS.md) and [docs/setup-device.md](../docs/setup-device.md) first.

The full zip is not like the Debian kiosk. Its `meta.json` has four steps: `amlmmc key`
(reads only), then `superbird-boot.bin` to `boot0` and to `boot1` (signed mainline U-Boot
behind the stock first stages), then `superbird.wic` to the user area from block 0: a new partition table that replaces
`reserved`, the stock env area, both bootloader copies and every stock partition. Details
and sources: [nocturne-flash.md](../docs/research/nocturne-flash.md). So before the first
flash of this image:

1. Two good full dumps exist, made and compared as AGENTS.md rule 1 says.
2. Raw copies of `reserved`, `boot0` and `boot1` are saved and checked. No tool here does
   that yet, and the normal dump skips them.
3. The way back from this image to the backup is written down. After this image, name-based
   restore commands cannot find partitions, so going back means raw writes.

The owner decided on 2026-12-21 that these writes are acceptable as long as the device
stays recoverable (#25). AGENTS.md rule 2 still applies: the flash needs the owner's go, and
everything it overwrites must be restorable from checked copies. Steps 2 and 3 above are not
done yet, so the full zip must not be flashed yet.

The system-only zip has one step, a write to the user area at `boot_a`'s first block. It
writes none of the areas brick-safety rule 2 names (bootloader, `boot0`, `boot1`, env,
`reserved`). It still needs a known-good image to fall back to (rule 4) and a person to
flash it (rule 5).

Not verified on hardware yet: that these images boot, that the kiosk shows the page, that
touch reaches it, that SSH answers over USB, that the system-only zip flashes and keeps
`data`, and the way back. (guess)
