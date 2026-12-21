# Side Thing image

Our Yocto image for the Car Thing. This folder is GPL-3.0 (see [LICENSE](LICENSE)); the
rest of the repo is MIT.

- `kas/sidething.yml` builds the image. It pulls the board support layer `meta-superbird`
  from [yocto-superbird](https://github.com/JoeyEamigh/yocto-superbird), pinned to the same
  commit Nocturne pins, and adds our layer.
- `kas/lowmem.yml` lowers build parallelism to 4 so the PC keeps RAM for other work.
- `meta-sidething/` is our layer. It is empty for the first boot (#25); `device-core`, the
  UI and the kiosk come in #26.

Nothing here is copied from Nocturne or yocto-superbird: they are referenced by URL and
commit. Why, and the license of each upstream part: [flash-licences.md](../docs/research/flash-licences.md).

## What the first image is

`superbird-bsp-image` from the board layer, with our hostname: mainline kernel, busybox,
OpenSSH and a USB network gadget (CDC-NCM, which Windows 10 and 11 drive without an extra
driver). No screen app yet.

It is a development image: `root` has **no password**, and SSH accepts it. The only
network is the USB link to the PC, but don't put this image on a device you lend out.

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

3. Build:

   ```bash
   KAS_CONTAINER_ENGINE=podman ~/.local/bin/kas-container build kas/sidething.yml:kas/lowmem.yml
   ```

   Leave out `:kas/lowmem.yml` on a machine with RAM to spare.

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

Measured on the first build (2026-12-21, 4 threads): 11 minutes, because 3,771 of the
4,137 tasks came from the shared-state mirror below. It used about 7 GB: `build/` 6.6 GB,
`sources/` 450 MB. A build without the mirror takes hours and far more space; plan for
60 GB free (guess). The WSL disk lives on `C:` by default and does not shrink by itself
when files are deleted.

BitBake prints one expected warning while `meta-sidething` has no recipes: `No bb files in
default matched BBFILE_PATTERN_sidething`.

The board layer's config downloads prebuilt shared state from the yocto-superbird
project's public mirror and the Yocto Project's mirror, and uses its hash-equivalence
server, which saves hours on a first build. That means trusting binaries built by that
project, the same trust as flashing Nocturne. To build everything from source instead,
add a kas file that sets `SSTATE_MIRRORS = ""` and `BB_HASHSERVE = "auto"`.

### Output

In `build/tmp/deploy/images/superbird/`:

- `superbird-bsp-image-superbird-flashthing.zip` (about 125 MB): the full image for
  `flashthing-cli`. It holds `superbird-boot.bin` (2 MiB), `superbird.wic` (1.43 GB) and
  `meta.json`, the list of flash steps.
- `superbird-bsp-image-superbird-flashthing-env-only.zip`: rewrites only the new `env`
  partition, for a device that already runs this image.

The file names without a timestamp are links to the newest build.

## Flashing

**Only a person flashes, never a coding agent.** Read the brick-safety rules in
[AGENTS.md](../AGENTS.md) and [docs/setup-device.md](../docs/setup-device.md) first.

This image is not like the Debian kiosk. Its `meta.json` has four steps: `amlmmc key`
(reads only), then `superbird-boot.bin` to `boot0` and to `boot1` (signed mainline U-Boot
behind the stock first stages), then `superbird.wic` to the user area from block 0: a new partition table that replaces
`reserved`, the stock env area, both bootloader copies and every stock partition. Details
and sources: [nocturne-flash.md](../docs/research/nocturne-flash.md). So before the first
flash of this image:

1. Two good full dumps exist (done for the owner's device).
2. Raw copies of `reserved`, `boot0` and `boot1` are saved and checked. No tool here does
   that yet, and the normal dump skips them.
3. The way back from this image to the backup is written down. After this image, name-based
   restore commands cannot find partitions, so going back means raw writes.

Not verified on hardware yet: that this image boots, that SSH answers over USB, and the way
back. (guess)
