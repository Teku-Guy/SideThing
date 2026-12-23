# meta-sidething

Side Thing's Yocto layer. It sits on top of `meta-superbird` (the Car Thing board layer from
[yocto-superbird](https://github.com/JoeyEamigh/yocto-superbird)) and holds only what makes
the image ours. GPL-3.0, like the rest of `image/`. We inherit the board layer's classes and install its packages. No file was copied
from yocto-superbird or Nocturne, but an image recipe on this board layer has to name the
same classes, packages and variables as the board layer's own images, so
`sidething-image-base.inc` and the packagegroups look like theirs in places. The root
filesystem's mkfs options (`-i 16384 -m 0 -O ^has_journal`) are the same as Nocturne's
(GPL-3.0), which we credit; we pass them through the board layer's variable instead of
copying Nocturne's layout file.

How to build and flash, and what survives a flash: [../README.md](../README.md).

## What is in it

| Path | What it does |
| --- | --- |
| `conf/distro/sidething.conf` | The `sidething` distro: `superbird.conf` plus our hostname, USB names, kiosk URL and state directory |
| `recipes-core/images/sidething-image-base.inc` | Shared image settings: package list, read-only ext4 root and its mkfs options, partition layout, the flashthing zip |
| `recipes-core/images/sidething-image.bb` | The release image. Removes the login features, `adbd`, the SSH and web mDNS adverts, masks the saved USB host role, SWUpdate and systemd's debug shell, and fails the build if any open login is left or the USB link unit would not run |
| `recipes-core/images/files/sidething-check-locked-down.sh` | The rules of that check, run by `sidething-image.bb` on the finished root filesystem and by `image/tests` on fake ones |
| `recipes-core/images/sidething-dev-image.bb` | The same root plus SSH and ADB as root with no password, and `packagegroup-sidething-dev` |
| `recipes-core/packagegroups/packagegroup-sidething-core.bb` | Board runtime, Weston, Chromium kiosk, our page, state directory and USB link unit |
| `recipes-core/packagegroups/packagegroup-sidething-dev.bb` | `rsync`, `evtest`, `htop`, `strace`, `iproute2`. Why each: `rsync` for the coming dev sync mode, `evtest` to read dial, button and touch events (#3), the rest to measure memory and debug. Also the SWUpdate socket drop-in, because SWUpdate runs in the dev image |
| `recipes-sidething/sidething-placeholder-ui/` | The static 800x480 page the kiosk opens until `device-core` serves the real UI (#28) |
| `recipes-sidething/sidething-state-dirs/` | A unit, ordered after the data partition's mount, that creates `/var/lib/sidething` (mode 0700) |
| `recipes-sidething/sidething-usb-ncm/` | In both images, inert while `/etc/usb-debugging-enabled` exists: removes the ADB function from the board layer's USB gadget and binds it, which `adbd`'s unit does otherwise. Retries on failure. If the gadget is already bound with ADB still in it, it fails and leaves the link alone. Depends on the board layer's names `c.1` and `ffs.adb` (guess: not run on a device) |
| `recipes-sidething/sidething-swupdate-socket/` | Dev image only (`sidething-image` masks SWUpdate): a drop-in that makes SWUpdate's two control sockets mode 0600 instead of systemd's default 0666. SWUpdate itself comes from the board layer; we ship no update path |

## Settings

Set in `conf/distro/sidething.conf`:

| Variable | Value | Used by |
| --- | --- | --- |
| `SUPERBIRD_HOSTNAME` | `sidething` | `/etc/hostname`, mDNS name |
| `SUPERBIRD_USB_GADGET_NAME` | `sidething` | a directory name under configfs; **no spaces**, the board layer's scripts use it unquoted |
| `SUPERBIRD_USB_GADGET_MANUFACTURER`, `SUPERBIRD_USB_GADGET_PRODUCT`, `SUPERBIRD_MDNS_SERVICE_NAME` | `Side Thing` | what the PC shows for the USB device and the mDNS service |
| `CHROMIUM_KIOSK_URL` | `file:///usr/share/sidething/placeholder/index.html` | baked into `/etc/default/chromium-kiosk` by the board layer's `chromium-kiosk` recipe |
| `SIDETHING_PLACEHOLDER_DIR` | `/usr/share/sidething/placeholder` | `sidething-placeholder-ui` |
| `SIDETHING_STATE_DIR` | `/var/lib/sidething` | `sidething-state-dirs`; `device-core` will read its config and token here |

Set in `recipes-core/images/sidething-image-base.inc`:

| Variable | Value | Why |
| --- | --- | --- |
| `SIDETHING_ROOT_MKFS_OPTS` | `-i 16384 -m 0 -O ^has_journal` | a read-only root needs no journal and no reserved blocks; used for both the disk image's slots and the `.ext4` |
| `SUPERBIRD_WKS_ROOTFS_FSTYPE` | `ext4 --mkfs-extraopts='-F …'` | the board layer's variable for the root type; we use it to hand wic the options above without copying the layout file. A trick: see [../README.md](../README.md), Measured |
| `IMAGE_ROOTFS_SIZE`, `IMAGE_ROOTFS_MAXSIZE` | the slot size | the `.ext4` is one slot big and the build fails if the files outgrow it |

Everything else (partition sizes, Chromium build options, boot policy) is inherited from
`superbird.conf` unchanged, which is also what lets the build reuse the board layer's
prebuilt shared state instead of compiling Chromium. The layer also depends on
meta-swupdate, which provides the `swupdate` package our socket drop-in changes; the board
layer's kas file already pulls it in at a pinned commit.

## Adding to it

- A new recipe goes under `recipes-sidething/<name>/`. Add its package to
  `packagegroup-sidething-core` (or `-dev`), not to the image recipes.
- `device-core` (#28) will be a Rust recipe here plus a systemd unit; the kiosk URL then
  changes from the placeholder file to its local address. Its unit needs
  `RequiresMountsFor=/var/lib/sidething` and `After=sidething-state-dirs.service`.
- Anything that opens a login or a shell goes in `sidething-dev-image.bb` only. The check
  (`sidething-check-locked-down.sh`) knows about empty passwords, password hashes, SSH servers, `adbd`,
  the saved USB host role, SWUpdate, the debug shell, credential files and console logins
  without a password; teach it about any new door,
  with a test in `image/tests/test_locked_down.py`. How to run the tests: [../README.md](../README.md), Tests.
- If a file is ever adapted from Nocturne's `meta-nocturne`, keep its `COPYING.MIT` notice
  next to it. Never copy from yocto-superbird: it has no licence file
  ([flash-licences.md](../../docs/research/flash-licences.md)).
