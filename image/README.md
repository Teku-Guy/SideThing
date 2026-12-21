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

Disk space: plan for 60 GB free in the WSL disk (guess, to be replaced with the measured
size after the first build). The WSL disk lives on `C:` by default.

The board layer's config downloads prebuilt shared state from the yocto-superbird
project's public mirror and the Yocto Project's mirror, and uses its hash-equivalence
server, which saves hours on a first build. That means trusting binaries built by that
project, the same trust as flashing Nocturne. To build everything from source instead,
add a kas file that sets `SSTATE_MIRRORS = ""` and `BB_HASHSERVE = "auto"`.

### Output

In `build/tmp/deploy/images/superbird/`:

- `superbird-bsp-image-superbird-flashthing.zip`: the full image for `flashthing-cli`
- `superbird-bsp-image-superbird.wic`: the raw disk image inside it

## Flashing

**Only a person flashes, never a coding agent.** Read the brick-safety rules in
[AGENTS.md](../AGENTS.md) and [docs/setup-device.md](../docs/setup-device.md) first.

This image is not like the Debian kiosk. Its flashthing zip writes `boot0` and `boot1`
(mainline U-Boot), then the user area from block 0: a new partition table that replaces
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
