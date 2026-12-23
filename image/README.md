# Side Thing image

Our Yocto image for the Car Thing. This folder is GPL-3.0 (see [LICENSE](LICENSE)); the
rest of the repo is MIT.

- `kas/sidething.yml` builds the two images, the dev image first. It pulls the board support layer `meta-superbird`
  from [yocto-superbird](https://github.com/JoeyEamigh/yocto-superbird), pinned to the same
  commit Nocturne pins, and adds our layer.
- `kas/lowmem.yml` limits the build to 4 BitBake tasks with 4 compile jobs each, so the PC
  keeps RAM for other work.
- `kas/from-source.yml` turns off the upstream binary caches (see below).
- `meta-sidething/` is our layer: the `sidething` distro, the images, the USB link without ADB,
  the placeholder page and the state directory. Its own [README](meta-sidething/README.md) lists every file.
- `tests/` checks all of this without a device (see Tests).

yocto-superbird is referenced by URL and commit, never copied: we inherit the board layer's
classes and install its packages. The `includes` and `repos` blocks of `kas/sidething.yml`
follow Nocturne's
[`image/kas/nocturne.yml`](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/kas/nocturne.yml)
(GPL-3.0, like this folder). The license of each upstream part:
[flash-licences.md](../docs/research/flash-licences.md).

Links marked `B:` below point into yocto-superbird at the pinned commit
(`https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/`).
`S:` is meta-swupdate, `O:` meta-openembedded and `U:` the board layer's U-Boot, each at the
commit the build pins.

Nothing here has run on a Car Thing yet. What we checked, we checked in the files the build
produced; everything about what the device then does is marked (guess).

## What the images are

Both boot the mainline kernel into Weston (Wayland) and a fullscreen Chromium kiosk that
opens a placeholder page stored on the device: "Side Thing", a running clock and a touch
counter, with a mark in each corner of the 800x480 panel. `device-core` and the real UI
replace the page with #28.

| Image | Logins | Adds |
| --- | --- | --- |
| `sidething-image` | none: no SSH server, no ADB, no password that works | nothing: this is the one that becomes the release image |
| `sidething-dev-image` | open: SSH and ADB as root with no password, root shell on the serial console | `rsync`, `evtest`, `htop`, `strace`, `iproute2` |

What both carry: the board runtime (USB gadget with a CDC-NCM network function; Windows 10
and 11 should drive NCM without an extra driver (guess); first-boot data partition; A/B
slots; SWUpdate, which we do not use yet, see Updates), Mesa, Weston in kiosk mode, the board layer's Chromium build
(`cast_shell`) and its `chromium-kiosk` launcher. The root filesystem is ext4, mounted
read-only; everything writable is under `/var`.

### Logins: what `sidething-image` closes

The board layer's kas file gives every image an SSH server, an empty root password and a
root shell on the serial console through `EXTRA_IMAGE_FEATURES`
([B: kas/base.yml#L85](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/kas/base.yml#L85)). Its USB gadget package also depends on `adbd`
([B: superbird-usb-gadget_0.1.bb#L75](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-usb-gadget/superbird-usb-gadget_0.1.bb#L75)),
which meta-openembedded builds to run as root
([O: adbd.mk#L124](https://github.com/openembedded/meta-openembedded/blob/420222862f5a6d95023b8f5f3b7e1808b2264ef9/meta-oe/recipes-devtools/android-tools/android-tools/adbd.mk#L124))
and which asks for no key (guess, from the source: its key check is switched on by an
Android system property that does not exist here).

`sidething-image.bb` takes all of that out, in our layer:

- `IMAGE_FEATURES:remove` drops the login features. Without `empty-root-password`,
  the build replaces root's empty password with `*`, which no password matches.
- **No SSH server at all**, not key-only. A key-only server needs a public key in the
  read-only root, so someone has to decide whose key that is and how it is replaced, and
  the release image has no job for a shell: `device-core` will talk to the PC over its own
  token-protected link. Development happens on the dev image.
- `adbd`, the file that switches it on (`/etc/usb-debugging-enabled`) and its boot link are
  deleted from the root filesystem. The package itself cannot be left out: the board
  layer's gadget package needs it, and a `bbappend` would also take it out of the dev image.
  Deleting the files in the release image's own build step leaves the dev image unchanged.
- The mDNS adverts for SSH and for the board layer's web port (nothing listens there) are
  deleted.
- The board layer can save `host` as the USB port's role on the data partition and apply it
  at every boot
  ([B: superbird-usb-role.service](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-bsp/superbird-usb-role/files/superbird-usb-role.service)).
  In host role there is no gadget, so this image would have no USB link. Its unit is masked
  here, so the release image always boots in device role. (guess: not run on a device)
- A check at the end of the root filesystem build (`sidething-check-locked-down.sh`) stops the build if an account has an
  empty password or a password hash (in `/etc/shadow` or `/etc/passwd`), an SSH server or
  `adbd` is present, the role unit, SWUpdate or `debug-shell.service` is not masked, a file
  sits in a systemd credential folder, or a unit in either unit tree
  (`/usr/lib/systemd/system`, `/etc/systemd/system`, drop-ins included) starts `agetty`,
  `login` or `sulogin` in a way that skips the password. It also stops if one of the three
  units behind the USB link (`superbird-usb-gadget`, `sidething-usb-ncm` (next paragraph),
  `systemd-networkd`) is missing, not enabled, masked or changed by a drop-in, or if the
  `sidething-usb-ncm` script is not executable. It knows only these doors: a unit of our own
  that ran a shell on the console would pass.
- systemd's `debug-shell.service`, a root shell on `/dev/tty9`, is installed but not enabled.
  It is masked here, so `systemd.debug_shell` on the kernel command line cannot start it
  either. That command line is in `extlinux.conf`, the board layer's file; it does not set
  the option, and `image/tests/check_built_images.py` checks that after a build.

One thing had to be added. The board layer leaves the last step of USB bring-up, binding
the gadget to the USB controller, to `adbd`'s unit
([B: superbird-usb-gadget.sh#L84](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-usb-gadget/superbird-usb-gadget/superbird-usb-gadget.sh#L84),
[B: adbd-superbird.conf#L31](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-usb-gadget/superbird-usb-gadget/adbd-superbird.conf#L31)).
Without `adbd` there would be no USB network either. `sidething-usb-ncm` (ours, in both
images) removes the ADB function from the gadget and does the bind, with up to five tries
two seconds apart. It does nothing while `/etc/usb-debugging-enabled` exists, so the dev
image as built binds through `adbd` exactly as the board layer's images do. **This is the
least proven part of the release image: if it fails on the device, the release image has
no USB link and no way in, and the fix is a new flash.** That is why the dev image is
flashed first and this unit is rehearsed on it (see Flashing). (guess)

Checked in the root filesystems built on 2026-12-22 (read with `debugfs` from the `.ext4`):

| | `sidething-image` | `sidething-dev-image` |
| --- | --- | --- |
| `root` line in `/etc/shadow` | `root:*:15069:0:99999:7:::` | `root::15069:0:99999:7:::` |
| `/usr/sbin/sshd` | absent, and no `openssh` package in the manifest | present; `PermitRootLogin yes`, `PermitEmptyPasswords yes` |
| `/usr/bin/adbd`, `/etc/usb-debugging-enabled`, boot link | absent | present |
| `sidething-usb-ncm.service` | present and enabled; runs, since the file above is gone | present and enabled; skipped by its condition while the file above exists |
| `superbird-usb-role.service` | masked (link to `/dev/null`) | enabled, as upstream |
| `debug-shell.service` | masked (link to `/dev/null`) | installed, not enabled |
| Serial console | `agetty` with no `--autologin` | `agetty --autologin root` |
| `/etc/avahi/services/ssh.service`, `http.service` | absent | present |
| `swupdate` daemon and socket units | masked (links to `/dev/null`); our socket drop-in is not installed | enabled, socket made root-only by our drop-in |
| `superbird-ota`, `swupdate-client` | absent | absent |

What that leaves on `sidething-image`: the serial pads should still show a login prompt
that no account can pass (guess: root's password is `*` and no other account has one, but
not tried on a device). U-Boot's own console and USB modes are not changed by any of this. Its on-screen boot menu
offers "Target Disk Mode", which exports the eMMC's whole user area (every
partition, but not `boot0` or `boot1`) to a PC as a writable USB disk
([U: cmd_bootmenu.c](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/cmd_bootmenu.c#L100)),
and "Fastboot", which AGENTS.md rule 3 bans. So the lock-down stops programs on the PC and
the network, not a person holding the device. Never select Fastboot: recovery uses the
chip's own USB mode (buttons 1 and 4). **Fastboot is the first entry in that menu and is
already highlighted when it opens**, and the menu also opens by itself when buttons 1 and 4
were held but the USB connection failed
([U: spotify-carthing.c#L382-L392](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L382-L392)).
If a boot menu or a failure screen appears, do not press the knob: unplug, change the cable
or port, and try buttons 1 and 4 again. Never let Windows "initialise" or format that disk if it appears. Apart from
that menu, the only way to change a `sidething-image` device is a full flash. (guess)
**Start on the dev image** (see Flashing).

`sidething-dev-image` is wide open on purpose. Its only network is the USB link to the PC,
but any program on that PC can reach it. Don't put it on a device you lend out.

Chromium's DevTools port listens on the device's loopback only. To inspect the page from
the PC, forward it over SSH (dev image only): `ssh -L 9223:127.0.0.1:9223 root@sidething.local`, then open
`chrome://inspect`. (guess)

## Writable data: what survives which flash

`device-core` will keep its config and the pairing token in **`/var/lib/sidething`**
(mode 0700, root). `sidething-state-dirs` creates it at every boot if it is missing,
so it also comes back empty after a wipe. The unit that makes it,
`sidething-state-dirs.service`, waits for the data partition: the board layer mounts it
with `nofail`
([B: fstab#L1](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/base-files/base-files/fstab#L1)),
so the usual `tmpfiles.d` run is not ordered after it and, on a first boot, would come while
the partition is still being formatted. The board layer's own users of `/var` wait the same
way ([B: superbird-init.service#L6](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-init/files/superbird-init.service#L6)).
`device-core`'s unit (#28) must do the same: `RequiresMountsFor=/var/lib/sidething` and
`After=sidething-state-dirs.service`. Without the first it could start before the partition
is there and fail to read its token. (guess)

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
| Reboot, power loss | kept (guess) | it is a normal ext4 partition |
| Flash `…-flashthing-env-only.zip` (we don't use it, see Output) | kept (guess) | writes only the `env` partition ([B: mainline-flashthing.bbclass#L125-L134](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L125-L134)) |
| Flash the full `…-flashthing.zip` | **not predictable**: may be wiped, may come back (guess) | see below |
| Factory reset (`factory_reset=1` in the U-Boot env) | **wiped** (guess) | the deliberate wipe, see below: the board layer erases the filesystem signature on `data` at the next boot ([B: superbird-factory-reset.sh#L7-L19](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-factory-reset/files/superbird-factory-reset.sh#L7-L19)) |
| Going back to stock or the Debian kiosk | gone | those layouts put other partitions there |

Why a full flash is not predictable. Its last step writes the whole disk image from block 0
([B: mainline-flashthing.bbclass#L87-L92](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L87-L92)).
That replaces the partition table with one that has no `data`, so the next boot makes
`data` again, in the same place, over the old files. The disk image is 34 blocks longer
than its last partition: it ends with the backup copy of the partition table, at blocks
2793472 to 2793505. `bandaid` ends at block 2793471, so those 34 blocks are the first 34
blocks of `data`, where ext4 keeps its main superblock. Nothing else in `data` is written.
Two things then act on the partition at boot:

- `x-systemd.makefs` no longer sees a filesystem and would format it.
- `superbird-fsck@data.service` runs `e2fsck -p` and, when that refuses, `e2fsck -f -y`
  ([B: superbird-fsck.sh#L57-L80](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-fsck/files/superbird-fsck.sh#L57-L80)),
  which can rebuild the filesystem from a backup superblock further in.

Nothing orders one against the other: the fsck unit is only ordered before
`local-fs-pre.target`
([B: superbird-fsck@.service#L4-L5](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-fsck/files/superbird-fsck%40.service#L4-L5)),
and systemd does not order the unit it generates for `x-systemd.makefs` after that target
([systemd v259: generator.c#L690](https://github.com/systemd/systemd/blob/v259/src/shared/generator.c#L690)).
We tried both halves on the build PC, on an ext4 file with a test token in
`lib/sidething`: after the disk image's last 34 blocks are copied over its start, `blkid`
finds no filesystem, and the two `e2fsck` commands above bring the filesystem and the token
back. Which one wins on a device is not known. (guess)

So **do not rely on a full flash to keep `/var/lib/sidething`, or to wipe it.** An old
config and pairing token can come back after a flash:

- On `sidething-dev-image`, copy off what you want to keep before a full flash.
- `sidething-image` has no shell, so nothing can be copied off it. Expect to pair again
  after a full flash.
- To wipe on purpose, use the board layer's factory reset. It runs after the fsck and
  before the format, because it waits for the `env` mount
  ([B: superbird-factory-reset.service#L4-L7](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-factory-reset/files/superbird-factory-reset.service#L4-L7)).
  It clears its flag before it wipes
  ([B: superbird-factory-reset.sh#L10-L16](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-factory-reset/files/superbird-factory-reset.sh#L10-L16)),
  so a power cut between the two leaves the old data in place with no reset pending: check,
  and arm it again if needed. It is not a secure erase either: old blocks stay on the chip
  until something overwrites them. Arming it takes a root shell
  (`fw_setenv factory_reset 1`), so today only the dev image can do it. That command writes
  the `env` partition, an area AGENTS.md rule 2 protects, so it needs the owner's go. (guess)

Only an A/B update would keep the data by design, and v1 ships none (next section). A
flashthing zip that writes only the system partitions at fixed block numbers was tried and
dropped in review: on a device with any other partition layout it would land on the wrong
partitions.

`bandaid` (192 MiB, mounted at `/var/lib/bandaid`) is the board layer's place for app files
that can be updated without a new root filesystem. We don't use it yet. The full zip
overwrites it with an empty filesystem.

## Updates that keep data: not shipped yet

The v1 spec (#13) has no over-the-air updates, and an earlier version of this branch that
built A/B update bundles on the board layer's updater was taken out after review. This
section keeps what we learned, as the requirements a future ticket must meet. (guess, all
of this section: nothing here has run on a device)

**How the board layer's updater works.** `superbird-ota <file>.swu` reads `slot_active`
from the U-Boot environment and asks SWUpdate for the other slot
([B: superbird-ota.sh#L8-L16](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-ota/files/superbird-ota.sh#L8-L16)).
SWUpdate writes `boot.vfat` to `boot_X` and the root filesystem to `root_X`, found by
partition name, and only if both succeed sets `slot_active` to the new slot and
`slot_X_tries` to 3
([B: full/sw-description#L12-L53](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-bsp-update/files/full/sw-description#L12-L53)).
`data` and `bandaid` are not written. U-Boot takes one try off the active slot at every
boot ([U: spotify-carthing.c#L880-L922](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L880-L922));
Linux puts it back to 3 after 60 seconds up
([B: superbird-slot-ok.timer#L5](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-slot-ok/files/superbird-slot-ok.timer#L5));
at zero U-Boot boots the other slot. The environment is one file on a FAT partition with no
second copy ([B: fw_env.config#L4](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/superbird-base-files/files/fw_env.config#L4)).

**Hazards found in review, so requirements for any future update path:**

1. Pick the target from the slot that is running (`superbird.slot=` on the kernel command
   line), never from `slot_active`. `slot_active` names the next-boot slot, so a second
   install before a reboot, or a failed read of the environment, would raw-write the
   running root.
2. A rollback must not bring back an open image: after one update the other slot still
   holds the old one, which may be a dev image with an open root login. A release device
   must never hold a dev image in either slot.
3. A dev bundle must not install on a release device (it would reopen it), and the other
   way round needs an owner decision.
4. Bundles are not signed and SWUpdate does not check: meta-swupdate's default build has
   `CONFIG_SIGNED_IMAGES` off
   ([S: defconfig#L58](https://github.com/sbabic/meta-swupdate/blob/48b1bf09b565f9927d7b52d48703028ba6c29526/recipes-support/swupdate/swupdate/defconfig#L58)),
   the board layer's config has an empty `public-key-file`
   ([B: swupdate.cfg#L8](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-extended/swupdate-config/files/swupdate.cfg#L8))
   and its `sw-description` carries no image hashes. Signing needs a key pair the owner
   keeps, the public key in the image, SWUpdate rebuilt with checking, and our own
   `sw-description`; Nocturne does this with its own key
   ([N: nocturne-keys.bb](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/recipes-core/nocturne-keys/nocturne-keys.bb)).
5. The 60-second "good" mark does not check that the kiosk, `device-core` or the USB link
   works. A health check must hold it back.
6. Any recipe must be our own work under GPL-3.0: the board layer's example layers have no
   licence ([flash-licences.md](../docs/research/flash-licences.md)).

**What is still installed.** The board layer's runtime packagegroup installs SWUpdate in
both images
([B: packagegroup-superbird-runtime.bb](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/recipes-core/packagegroups/packagegroup-superbird-runtime.bb)).
We add no update tooling (`superbird-ota` and `swupdate-client` are not in either image),
and `sidething-image` masks SWUpdate's daemon and socket. On the dev image it runs:
SWUpdate listens on two Unix sockets in `/tmp`, and meta-swupdate's socket unit sets no
mode ([S: swupdate.socket.tmpl#L6-L8](https://github.com/sbabic/meta-swupdate/blob/48b1bf09b565f9927d7b52d48703028ba6c29526/recipes-support/swupdate/swupdate/swupdate.socket.tmpl#L6-L8)),
which with systemd means 0666: any local process could install a root filesystem. Our
`sidething-swupdate-socket` drop-in, in the dev image only, sets them to 0600. That covers only sockets systemd
creates: if the daemon is ever started without socket activation, SWUpdate creates the
sockets itself and sets them to 0666
([SWUpdate 2025.12: core/network_utils.c#L75](https://github.com/sbabic/swupdate/blob/2025.12/core/network_utils.c#L75)).
Its web server is not installed (no `swupdate-www` in the manifest).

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

   Leave out `:kas/lowmem.yml` on a machine with RAM to spare. To build one thing, add
   `--target sidething-dev-image`.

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
`:kas/from-source.yml` to the build command **and start from an empty build folder**. The
kas file only stops new downloads: shared state already fetched into `build/sstate-cache/`
is still used, so in a folder that has built before most of the image would still come from
the mirror's binaries. Move `build/` away first, or point `KAS_BUILD_DIR` at a new folder
inside the WSL filesystem. The kas file replaces the board layer's
`cache-bridgething` and `hashequiv` blocks by name; a block with another name would leave
the upstream settings in the config next to ours, and the upstream ones could win. Plan for
a day and 100 GB free. Not run yet. (guess)

Our distro keeps every `superbird.conf` setting for that reason. Changing Chromium's build
options, the compiler flags or the pinned commit makes the mirror miss. Check before a long
build:

```bash
KAS_CONTAINER_ENGINE=podman ~/.local/bin/kas-container shell kas/sidething.yml:kas/lowmem.yml \
  -c 'bitbake -n sidething-dev-image sidething-image' | grep 'do_compile)'
```

If `chromium-ozone-wayland` is in that list, stop: it would compile from source.

### Measured

2026-12-22, 4 threads, everything already in the local cache, both images rebuilt after a
recipe change: about 2 minutes. The first build with the mirror took
12 min 24 s and left `build/` at 19 GB.

| What | `sidething-image` | `sidething-dev-image` |
| --- | --- | --- |
| Disk image (`.wic`) | 1.43 GB (1,430,275,072 bytes) | the same: the partition sizes are fixed |
| Full zip | 357 MB | 363 MB |
| Root filesystem (`.ext4`) | 516 MiB, the whole slot | the same |
| Free in the root filesystem | 96.3 MiB (24,650 blocks) | 87.8 MiB (22,471 blocks) |

The biggest parts of the root filesystem are Chromium (176 MB, of which the `cast_shell`
binary is 154 MB), the fonts the kiosk launcher depends on (41 MB), ICU data (32 MB) and
Mesa (21 MB).

Where the free space came from. Before this change `sidething-image` had 67.4 MiB free, of
which 25.8 MiB was held back for root. Leaving out the SSH server gave 4.5 MiB. The rest is
the filesystem itself: a root that is never written needs no journal (16 MiB) and no blocks
held back for root, and one inode per 16 KiB is still four times what the image uses
(8,268 of 33,040), which gives back 8 MiB of inode tables. `e2fsck -fn` passes on the
result.

Nocturne gets the same from its own copy of the partition layout file
([N: nocturne-mainline.wks.in#L7](https://github.com/usenocturne/nocturne/blob/fda77b69735f5be8c82d99898adacb749baa85ba/image/meta-nocturne/files/wic/nocturne-mainline.wks.in#L7)).
We did not copy it. The board layer's layout file writes one variable straight after
`--fstype=` on its two root lines
([B: superbird-mainline.wks.in#L5-L7](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/files/wic/superbird-mainline.wks.in#L5-L7),
[B: superbird.conf#L54](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/conf/distro/superbird.conf#L54)), so
`sidething-image-base.inc` sets that variable to `ext4 --mkfs-extraopts='…'`. The three options
themselves are Nocturne's (credit to it). It is a trick,
it depends on that one line of the board layer, and the build shows the result in
`<image>-superbird-mainline.wks`. Every partition starts where it did and is as big as it was. If the board layer changes that line, we write our own layout file.
Raising `SUPERBIRD_ROOT_PART_SIZE` also makes room but changes the partition table, so it
needs a full flash and would make any future update bundle for the old layout unusable.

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
- `<image>-superbird.ext4`: the root filesystem alone, one slot big, for inspecting what
  was built (`debugfs`). It is not flashed by itself.
- `<image>-superbird-flashthing-env-only.zip`: the board layer's class always makes this.
  **We do not use it.** It writes a small FAT image to a block number worked out from this
  build's partition table, and nothing checks what is at that block on the device
  ([B: mainline-flashthing.bbclass#L125-L134](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L125-L134)).
  It is only right on a device that already runs an image with exactly this partition
  layout; on stock firmware or the Debian kiosk it would overwrite part of something else.
  It also resets the slot choice to `a`. `env` is also an area AGENTS.md rule 2 protects.

The file names without a timestamp are links to the newest build.

## Tests

From the repo root, on Linux or in WSL (a few seconds, no build needed):

```bash
python3 -m unittest discover -s image/tests
```

- `test_locked_down.py` runs the release image's lock-down check on fake root filesystems:
  one that passes, and one for each open door it must stop.
- `test_release_recipe.py` runs the shell functions of `sidething-image.bb` themselves, to
  show that a failed check stops the build.
- `test_usb_ncm.py` runs `sidething-usb-ncm` against a fake USB gadget.
- `test_static.py` reads the kas files, recipes, units, scripts and READMEs: pinned commits,
  missing files, unfilled placeholders, `systemd-analyze verify`, `shellcheck`, dead links,
  private details.

They need Python 3, git and a shell. A test that needs `shellcheck`, `systemd-analyze` or a
YAML reader (PyYAML or `yq`) is skipped where that is missing. CI has them all and fails
instead of skipping (`.github/workflows/image-tests.yml`). To add a case, copy the test next
to it.

CI does not build the images. After every build, check what came out (reads the deploy
folder only, needs `debugfs`):

```bash
python3 image/tests/check_built_images.py
```

It checks the Logins table above in both `.ext4` files, runs the lock-down check on files
copied out of them, reads the kernel command line, and checks that each full zip holds the
three expected files and the four expected flash steps. If it fails, do not flash.

**A pass does not mean "flash the zip as it is".** The script never opens `superbird.wic`,
which is what actually gets flashed: it reads the `.ext4` built from the same files. And it
expects `sparse: true` in `meta.json`, because the board layer builds it that way; that
setting has to be changed by hand first (see "A known problem with the full zip as built"
under Flashing).

None of this shows that an image boots or that its USB link comes up: the fakes only show
that our scripts do what we meant.

## Flashing

**Only a person flashes, never a coding agent.** Read the brick-safety rules in
[AGENTS.md](../AGENTS.md) and [docs/setup-device.md](../docs/setup-device.md) first.

**The first image to flash is `sidething-dev-image`.** Flash `sidething-image` only after
the dev image has booted on the device and the USB link rehearsal below has passed. The
release image has no shell, so if its USB link does not come up the only fix is another
full flash; the dev image keeps ADB, SSH and the serial console while you find out.

**USB link rehearsal (dev image).** This runs the release image's `sidething-usb-ncm` on the
dev image. (guess: none of it tried on a device yet)

1. Over SSH, start it in a unit that outlives the session, since the link drops for a moment:
   `systemd-run --unit sidething-rehearsal sh -c 'systemctl stop android-tools-adbd && /usr/libexec/sidething-usb-ncm'`.
   Stopping `adbd` unbinds the gadget; the script then takes the ADB function out and binds
   the network link alone. If stopping `adbd` fails, the script does not run. If the gadget
   is still bound with ADB in it, the script fails and leaves the link alone.
2. Check that the PC sees the USB network again and that `ssh root@sidething.local` works.
   Then check on the device, over that SSH session, that this is the network-only link:
   - `ls /sys/kernel/config/usb_gadget/sidething/configs/c.1` lists `ncm.usb0` and **not**
     `ffs.adb`;
   - `cat /sys/kernel/config/usb_gadget/sidething/UDC` prints a controller name;
   - `journalctl -u sidething-rehearsal` contains a line ending in "with the network
     function only" (systemd adds its own lines after it).

   All three must hold. `adb devices` on the PC no longer listing the device is not proof: a
   PC without an ADB driver never lists it.
3. Reboot. Nothing on the root was changed, so the dev image comes back with ADB as before.
   To run the rehearsal again without a reboot after a failed try, first run
   `systemctl reset-failed sidething-rehearsal`.
   If the link did not come back in step 2, use the serial console, or power-cycle: that
   also restores it.

A rehearsal of the boot path itself (dev image booted with `/etc/usb-debugging-enabled`
moved aside, after `mount -o remount,rw /`) is closer to the release image but changes the
root, and if the link then fails only the serial console gets you back in. Do it only with
the serial console wired, and put the file back afterwards. The root has no journal, so a
power cut while it is writable can damage it: run `sync; mount -o remount,ro /` before the
reboot, and again after putting the file back. (guess)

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
**do not flash these images yet.** The full pre-flash checklist is in
`docs/research/yocto-way-back.md` (PR #50).

**A known problem with the full zip as built.** Its `meta.json` marks the disk image step
`sparse: true`; the board layer's class hard-codes that
([B: mainline-flashthing.bbclass#L91](https://github.com/JoeyEamigh/yocto-superbird/blob/bcba74441aa9e35b3a07cc8f087277e8281a5a46/meta-superbird/classes/mainline-flashthing.bbclass#L91)).
[flashthing issue #5](https://github.com/JoeyEamigh/flashthing/issues/5) (open, one
reporter, one device, macOS) describes what happened with an archive the same size as ours:
flashthing 0.6.0 wrote `boot0` and `boot1`, started one erase of the whole image range,
timed out after 10 seconds, and exited with status 0. At that point the device has the new
bootloader and a partly erased user area, so it does not boot, but burn mode still worked
and a second flash succeeded. The reporter's way through was to unpack the zip, change only
that one field to `false`, and give `flashthing-cli` the folder; the write then took about
four minutes.

We do not change the zip in the build: a flash archive that differs from the board layer's
is the owner's call, not a build script's. **Do not flash the zip as it is:** unpack it and
set `sparse` to `false` by hand, after checking that
the two other files (`superbird-boot.bin` and `superbird.wic`) still match the zip. Either way, do not trust the exit status: read
the log to the last line. Whether the same timeout happens on Windows is not known. (guess)

Not verified on hardware yet: that these images boot, that the kiosk shows the page, that
touch reaches it, that SSH answers over USB on the dev image, that `sidething-image` brings its USB link up
without ADB, the boot time, and the way back. (guess)

Open items:

- **Slot-good mark and the USB link.** We did not make `superbird-slot-ok.service` wait for
  `sidething-usb-ncm` on the release image. After a full flash both slots hold the same
  image, so falling back to the other slot cannot help. Revisit with any update path.
- **First boot after a full flash: the data partition may fail to mount.** The board
  layer's repair step and systemd's format step for `data` are not ordered against each
  other. If the repair holds the partition while the format tries to open it, the format
  can fail, `/var` then does not mount, and the state directory and the kiosk do not start
  that boot. A reboot should clear it. The board layer's own images have the same
  behaviour; we have not changed it. (guess: read from the units, not seen on a device)
- **Two bad slots.** With two bad slots, U-Boot never gives up and never opens a recovery
  mode by itself. When
  the active slot's tries reach zero it makes the other slot active, gives it 3 new tries
  and resets, so two bad slots alternate for ever
  ([U: spotify-carthing.c#L916-L922](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L916-L922),
  [#L946-L961](https://github.com/ThingLabsOSS/superbird-uboot/blob/89aaad01944b8f9c3962b6a5695b453e5d5e1bb7/board/amlogic/spotify-carthing/spotify-carthing.c#L946-L961)).
  A boot that hangs only moves this on when something resets the device. The way out is the
  chip's own USB mode (hold buttons 1 and 4 while plugging in) and a reflash. If a boot menu
  or a failure screen appears instead, do not press the knob (Fastboot is preselected):
  unplug, change the cable or port, and try again. (guess: read in the source, not seen on
  a device)
- Persisted host role on the dev image: the dev image still applies it, as upstream. On a
  dev device set to host role, the serial console is the way back. (guess)
- Not done yet for #26: `device-core` in the image (waits on #28), the dev sync mode, and
  any update path (see Updates).
